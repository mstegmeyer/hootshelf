import { newerPlaceWaitMs } from "@hootshelf/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlayerCalls } from "./player-calls";
import { createPlayer } from "./player-controller";
import { createPlayerSettings } from "./player-settings";
import { openKey } from "./tracking";

const start = new Date(2026, 11, 13, 12).getTime();
const book = { id: "b1", title: "Emma", authors: ["Austen"], coverUrl: null };
const fileId = "f1";
const minute = 60_000;
/** Two tracks of one and two minutes, each a chapter. */
const detail = {
  duration: 3 * minute,
  tracks: [
    { position: 1, duration: minute, url: "/one.mp3" },
    { position: 2, duration: 2 * minute, url: "/two.mp3" },
  ],
  chapters: [
    { title: "One", start: 0 },
    { title: "Two", start: minute },
  ],
};

/** The audio element, as far as the player sees it; a test says what it does. */
class FakeAudio extends EventTarget {
  src = "";
  currentTime = 0;
  paused = true;
  ended = false;
  playbackRate = 1;
  defaultPlaybackRate = 1;
  play = vi.fn(async () => {
    this.paused = false;
  });
  pause = vi.fn(() => {
    this.paused = true;
  });
  load = vi.fn();
  removeAttribute = vi.fn(() => {
    this.src = "";
  });

  emit(event: string) {
    this.dispatchEvent(new Event(event));
  }
  reaches(ms: number) {
    this.currentTime = ms / 1000;
    this.emit("timeupdate");
  }
}

/** The place as the server keeps it: the one reached last, with a revision that grows with each change. */
function fakeServer() {
  type Place = { locator: string; reachedAt: number; revision: number };
  let place: Place | null = null;
  let revision = 0;
  const store = (locator: string, reachedAt = Date.now()) => {
    if (place && reachedAt < place.reachedAt) return place;
    revision += 1;
    place = { locator, reachedAt, revision };
    return place;
  };
  const calls = {
    book: vi.fn(async () => ({
      files: [{ id: fileId, format: "audio", missing: false }],
    })),
    audiobook: vi.fn(async () => detail),
    place: vi.fn(async () => place),
    reading: vi.fn(
      async (): Promise<{ current: { time: number } | null }> => ({
        current: null,
      }),
    ),
    knownStatus: vi.fn((): string | undefined => undefined),
    savePlace: vi.fn(
      async ({
        body,
      }: Parameters<PlayerCalls["savePlace"]>[0]): Promise<Place | undefined> =>
        store(body.locator, body.reachedAt),
    ),
    logProgress: vi.fn(
      async (_: Parameters<PlayerCalls["logProgress"]>[0]) => {},
    ),
    takeProgressBack: vi.fn(
      async (_: Parameters<PlayerCalls["takeProgressBack"]>[0]) => {},
    ),
  };
  return { calls, store };
}

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    key: (index: number) => [...data.keys()][index] ?? null,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

function setup() {
  const audio = new FakeAudio();
  const { calls, store } = fakeServer();
  const storage = memoryStorage();
  const isOnline = vi.fn(() => true);
  const settings = createPlayerSettings({
    storage,
    now: Date.now,
    send: () => {},
  });
  const player = createPlayer({
    calls: calls as unknown as PlayerCalls,
    storage,
    settings,
    now: Date.now,
    isOnline,
    showPosition: () => {},
  });
  const detach = player.attach(audio);
  return {
    audio,
    calls,
    storage,
    isOnline,
    player,
    settings,
    detach,
    /** The same person listens on another device. */
    listenElsewhere: (time: number) => store(String(time)),
    /** Opens the book and lets its first track load. */
    openAndLoad: async () => {
      await player.open(book, fileId);
      audio.emit("loadedmetadata");
    },
    savedPlaces: () =>
      calls.savePlace.mock.calls.map(([{ body }]) => Number(body.locator)),
  };
}

const settled = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers({ now: start });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("opening", () => {
  it("plays from the stored place, in the track it falls in", async () => {
    const { audio, player, storage, listenElsewhere, openAndLoad } = setup();
    listenElsewhere(70_000);

    await openAndLoad();

    expect(audio.src).toBe("/two.mp3");
    expect(audio.currentTime).toBe(10);
    expect(audio.play).toHaveBeenCalledOnce();
    expect(player.time.get()).toBe(70_000);
    expect(player.state.get()).toMatchObject({
      isPlaying: true,
      chapterIndex: 1,
    });
    expect(JSON.parse(storage.getItem(openKey) ?? "")).toEqual({
      book,
      fileId,
    });
  });

  it("starts at the time last logged without a stored place", async () => {
    const { calls, player, openAndLoad } = setup();
    calls.reading.mockResolvedValue({ current: { time: 30_000 } });

    await openAndLoad();

    expect(player.time.get()).toBe(30_000);
  });

  it("opens the book asked for last, however slow the first one is", async () => {
    const { calls, player } = setup();
    const slow = Promise.withResolvers<typeof detail>();
    calls.audiobook.mockReturnValueOnce(slow.promise);

    const first = player.open(book, "slow");
    await player.open(book, fileId);
    slow.resolve(detail);
    await first;

    expect(player.state.get().loaded?.fileId).toBe(fileId);
  });

  it("saves the place of the book it replaces", async () => {
    const { audio, player, calls, openAndLoad } = setup();
    await openAndLoad();
    audio.reaches(20_000);

    await player.open({ ...book, id: "b2" }, "f2");

    expect(calls.savePlace).toHaveBeenCalledOnce();
    expect(calls.savePlace.mock.calls[0]?.[0]).toMatchObject({
      fileId,
      body: { locator: "20000" },
    });
  });

  it("saves nothing when the browser refuses to play", async () => {
    const { audio, player, calls } = setup();
    audio.play.mockRejectedValue(new DOMException("", "NotAllowedError"));

    await player.open(book, fileId);
    await settled();

    expect(player.state.get().isPlaying).toBe(false);
    expect(calls.savePlace).not.toHaveBeenCalled();
  });
});

describe("restoring", () => {
  function setupStored() {
    const all = setup();
    all.storage.setItem(openKey, JSON.stringify({ book, fileId }));
    all.listenElsewhere(70_000);
    return all;
  }

  it("comes back paused and saves nothing before it is played or moved", async () => {
    const { audio, calls, player } = setupStored();
    calls.knownStatus.mockReturnValue("reading");

    await player.restore();
    await player.flush();

    expect(player.time.get()).toBe(70_000);
    expect(player.state.get()).toMatchObject({
      loaded: { fileId },
      isPlaying: false,
    });
    expect(audio.play).not.toHaveBeenCalled();
    expect(calls.savePlace).not.toHaveBeenCalled();
    expect(calls.logProgress).not.toHaveBeenCalled();

    player.seek(80_000);
    expect(calls.savePlace).toHaveBeenCalledOnce();
  });

  it("forgets an audiobook whose files are gone or that cannot be asked for", async () => {
    for (const answer of [
      async () => ({ files: [{ id: fileId, format: "audio", missing: true }] }),
      async () => {
        throw new TypeError("Failed to fetch");
      },
    ]) {
      const { calls, player, storage } = setupStored();
      calls.book.mockImplementation(answer);

      await player.restore();

      expect(player.state.get().loaded).toBeNull();
      expect(storage.getItem(openKey)).toBeNull();
    }
  });

  it("does not replace what was opened meanwhile", async () => {
    const { player } = setupStored();

    const restored = player.restore();
    await player.open(book, "f2");
    await restored;

    expect(player.state.get().loaded?.fileId).toBe("f2");
  });
});

describe("playing", () => {
  it("saves the place and logs progress as it goes on, while reading", async () => {
    const { audio, calls, savedPlaces, openAndLoad } = setup();
    calls.knownStatus.mockReturnValue("reading");
    await openAndLoad();

    audio.reaches(29_000);
    await vi.advanceTimersByTimeAsync(30_000);
    audio.reaches(59_000);
    await vi.advanceTimersByTimeAsync(30_000);

    expect(savedPlaces()).toEqual([29_000, 59_000]);
    expect(calls.logProgress).toHaveBeenCalledOnce();
    expect(calls.logProgress.mock.calls[0]?.[0]).toMatchObject({
      bookId: "b1",
      date: "2026-12-13",
      time: 59_000,
    });
  });

  it("logs nothing for a book that is not being read", async () => {
    const { audio, calls, openAndLoad } = setup();
    await openAndLoad();

    audio.reaches(59_000);
    await vi.advanceTimersByTimeAsync(minute);

    expect(calls.logProgress).not.toHaveBeenCalled();
  });

  it("pauses when the sleep timer runs out", async () => {
    const { audio, player, openAndLoad } = setup();
    await openAndLoad();
    player.setSleep(15);

    await vi.advanceTimersByTimeAsync(15 * minute);

    expect(audio.paused).toBe(true);
    expect(player.state.get()).toMatchObject({ isPlaying: false, sleep: null });
  });

  it("gives a running sleep timer more minutes", async () => {
    const { audio, player, openAndLoad } = setup();
    await openAndLoad();
    player.setSleep(15);
    await vi.advanceTimersByTimeAsync(10 * minute);

    player.addSleepMinutes(5);
    expect(player.state.get().sleepSpan).toBe(20 * minute);
    await vi.advanceTimersByTimeAsync(9 * minute);
    expect(audio.paused).toBe(false);
    await vi.advanceTimersByTimeAsync(minute);

    expect(audio.paused).toBe(true);
  });

  it("plays at a speed that is tried out without keeping it", async () => {
    const { audio, player, settings, openAndLoad } = setup();
    await openAndLoad();

    player.previewRate(1.5);

    expect(audio.playbackRate).toBe(1.5);
    expect(player.state.get().rate).toBe(1.5);
    expect(settings.get().rate).toBe(1);
  });
});

describe("pausing", () => {
  /** Plays to 20 seconds and pauses there. */
  async function setupPaused() {
    const all = setup();
    await all.openAndLoad();
    all.audio.reaches(20_000);
    all.player.pause();
    await settled();
    all.audio.play.mockClear();
    return all;
  }

  it("saves the place once and leaves one saved elsewhere alone", async () => {
    const { calls, player, savedPlaces, listenElsewhere, detach } =
      await setupPaused();
    expect(savedPlaces()).toEqual([20_000]);

    listenElsewhere(90_000);
    await player.flush();
    await vi.advanceTimersByTimeAsync(5 * minute);
    detach();

    expect(calls.savePlace).toHaveBeenCalledOnce();
  });

  it("sends a place that did not arrive again, with the time it was reached", async () => {
    const { audio, calls, player, openAndLoad } = setup();
    calls.savePlace.mockResolvedValueOnce(undefined);
    await openAndLoad();
    audio.reaches(20_000);
    player.pause();
    await vi.advanceTimersByTimeAsync(minute);

    await player.flush();

    const [first, second] = calls.savePlace.mock.calls;
    expect(second).toEqual(first);
    expect(first?.[0].body.reachedAt).toBe(start);
  });

  it("is noticed when the browser does it, but not between two tracks", async () => {
    const { audio, player, openAndLoad } = setup();
    await openAndLoad();

    player.seek(70_000);
    audio.emit("pause");
    expect(player.state.get().isPlaying).toBe(true);

    audio.emit("loadedmetadata");
    audio.emit("pause");
    expect(player.state.get().isPlaying).toBe(false);
  });

  it("right after the start holds when the browser reports the start late", async () => {
    const { audio, player, openAndLoad } = setup();
    await openAndLoad();

    player.pause();
    audio.emit("play");

    expect(player.state.get().isPlaying).toBe(false);
  });

  it("plays on where it was", async () => {
    const { audio, player } = await setupPaused();

    player.toggle();
    await settled();

    expect(audio.play).toHaveBeenCalledOnce();
    expect(player.time.get()).toBe(20_000);
  });

  it("plays on at a newer place from another device", async () => {
    const { audio, player, savedPlaces, listenElsewhere } = await setupPaused();
    listenElsewhere(90_000);

    player.play();
    await settled();

    expect(player.time.get()).toBe(90_000);
    expect(audio.src).toBe("/two.mp3");
    expect(audio.play).toHaveBeenCalledOnce();
    await player.flush();
    expect(savedPlaces()).toEqual([20_000]);
  });

  it("plays on at a newer place also when its own save arrives late", async () => {
    const { audio, calls, player, openAndLoad, listenElsewhere } = setup();
    calls.savePlace.mockResolvedValueOnce(undefined);
    await openAndLoad();
    audio.reaches(20_000);
    player.pause();
    await vi.advanceTimersByTimeAsync(minute);
    listenElsewhere(90_000);
    await player.flush();

    player.play();
    await settled();

    expect(player.time.get()).toBe(90_000);
  });

  it("waits only shortly for the server to name a newer place", async () => {
    const { audio, calls, player } = await setupPaused();
    calls.place.mockReturnValue(new Promise(() => {}));

    player.play();
    // The browser reports the pause from before only now.
    audio.emit("pause");
    await vi.advanceTimersByTimeAsync(newerPlaceWaitMs - 1);
    expect(audio.play).not.toHaveBeenCalled();
    expect(player.state.get().isPlaying).toBe(true);

    await vi.advanceTimersByTimeAsync(1);
    expect(audio.play).toHaveBeenCalledOnce();
  });

  it("plays at once without a connection", async () => {
    const { audio, calls, isOnline, player } = await setupPaused();
    isOnline.mockReturnValue(false);
    calls.place.mockClear();

    player.play();
    await settled();

    expect(audio.play).toHaveBeenCalledOnce();
    expect(calls.place).not.toHaveBeenCalled();
  });

  it("does not play or jump after a pause or a move during the wait", async () => {
    const { audio, player, listenElsewhere } = await setupPaused();
    listenElsewhere(90_000);

    player.play();
    player.pause();
    await settled();
    expect(audio.play).not.toHaveBeenCalled();
    expect(player.time.get()).toBe(20_000);

    player.play();
    player.seek(30_000);
    await settled();
    expect(audio.play).toHaveBeenCalledOnce();
    expect(player.time.get()).toBe(30_000);
  });
});

describe("going back after a pause", () => {
  const second = 1000;
  const day = 24 * 60 * minute;

  /** Plays to `at`, pauses there and waits. */
  async function setupAfterPause(wait: number, at = 100_000) {
    const all = setup();
    all.calls.knownStatus.mockReturnValue("reading");
    all.listenElsewhere(at - 10_000);
    await all.openAndLoad();
    all.audio.reaches(at - minute);
    all.player.pause();
    await settled();
    await vi.advanceTimersByTimeAsync(wait);
    return all;
  }

  const resume = async (all: ReturnType<typeof setup>) => {
    all.player.play();
    await settled();
    all.audio.emit("loadedmetadata");
  };

  it("does not after a short pause and does more after a longer one", async () => {
    for (const [wait, at] of [
      [9 * second, 100_000],
      [minute, 95_000],
      [20 * minute, 85_000],
      [2 * day, 70_000],
    ] as const) {
      const all = await setupAfterPause(wait);
      await resume(all);

      expect(all.player.time.get()).toBe(at);
      expect(all.audio.currentTime).toBe((at - minute) / 1000);
    }
  });

  it("stops at the chapter's start", async () => {
    const all = await setupAfterPause(2 * day, 70_000);

    await resume(all);

    expect(all.player.time.get()).toBe(minute);
    expect(all.audio.src).toBe("/two.mp3");
  });

  it("does not after a jump, but again after listening on from there", async () => {
    const all = await setupAfterPause(minute);
    all.player.seek(150_000);
    await vi.advanceTimersByTimeAsync(day);
    await resume(all);
    expect(all.player.time.get()).toBe(150_000);

    all.audio.reaches(160_000 - minute);
    all.player.pause();
    await vi.advanceTimersByTimeAsync(day);
    await resume(all);
    expect(all.player.time.get()).toBe(130_000);
  });

  it("remembers the jump after a reload", async () => {
    const all = await setupAfterPause(minute);
    all.player.seek(150_000);
    await settled();
    all.detach();
    await vi.advanceTimersByTimeAsync(day);
    all.player.attach(all.audio);
    await all.player.close({ save: false });
    all.storage.setItem(openKey, JSON.stringify({ book, fileId }));

    await all.player.restore();
    await resume(all);

    expect(all.player.time.get()).toBe(150_000);
  });

  it("counts from when the place was reached, also after a reload", async () => {
    const all = setup();
    all.listenElsewhere(100_000);
    await vi.advanceTimersByTimeAsync(day);
    all.storage.setItem(openKey, JSON.stringify({ book, fileId }));
    await all.player.restore();
    expect(all.player.time.get()).toBe(100_000);

    await resume(all);

    expect(all.player.time.get()).toBe(70_000);
  });

  it("goes back when opening a book that plays at once", async () => {
    const all = setup();
    all.listenElsewhere(100_000);
    await vi.advanceTimersByTimeAsync(minute);

    await all.openAndLoad();

    expect(all.player.time.get()).toBe(95_000);
    expect(all.audio.currentTime).toBe(35);
  });

  it("takes a newer place from another device first, and its age", async () => {
    const all = await setupAfterPause(2 * day);
    all.listenElsewhere(150_000);
    await vi.advanceTimersByTimeAsync(minute);

    await resume(all);

    expect(all.player.time.get()).toBe(145_000);
  });

  it("does so when the audio element starts by itself", async () => {
    const all = await setupAfterPause(minute);

    all.audio.paused = false;
    all.audio.emit("play");

    expect(all.player.time.get()).toBe(95_000);
    expect(all.audio.currentTime).toBe(35);
  });

  it("can be switched off", async () => {
    const all = await setupAfterPause(day);
    all.settings.change({ rewind: false });

    await resume(all);

    expect(all.player.time.get()).toBe(100_000);
  });

  it("moves neither the saved place nor the progress backwards", async () => {
    const all = await setupAfterPause(2 * day);
    all.calls.savePlace.mockClear();
    all.calls.logProgress.mockClear();
    await resume(all);

    all.audio.reaches(80_000 - minute);
    await vi.advanceTimersByTimeAsync(minute);
    all.player.pause();
    await all.player.flush();

    expect(all.savedPlaces()).toEqual([]);
    expect(all.calls.logProgress.mock.calls.map(([{ time }]) => time)).toEqual(
      [],
    );

    await resume(all);
    all.audio.reaches(110_000 - minute);
    all.player.pause();
    await settled();
    expect(all.savedPlaces()).toEqual([110_000]);
    expect(all.calls.logProgress.mock.calls.map(([{ time }]) => time)).toEqual([
      110_000,
    ]);
  });

  it("does not hold the place back once the book starts over", async () => {
    const all = await setupAfterPause(minute, 170_000);
    await resume(all);
    all.audio.ended = true;
    all.audio.emit("pause");
    all.audio.emit("ended");
    await settled();
    all.calls.savePlace.mockClear();

    all.audio.ended = false;
    await resume(all);
    all.audio.reaches(20_000);
    all.player.pause();
    await settled();

    expect(all.savedPlaces()).toEqual([20_000]);
  });
});

describe("player settings", () => {
  it("apply at once, to the speed and the skip lengths", async () => {
    const { audio, player, settings, openAndLoad } = setup();
    await openAndLoad();

    settings.change({ rate: 1.15, skipForward: 45, skipBack: 10 });

    expect(audio.playbackRate).toBe(1.15);
    expect(player.state.get().rate).toBe(1.15);
    player.skipForward();
    expect(player.time.get()).toBe(45_000);
    player.skipBack();
    expect(player.time.get()).toBe(35_000);
  });
});

describe("a failed track", () => {
  it("is loaded again by the next play, at the same place", async () => {
    const { audio, player, openAndLoad } = setup();
    await openAndLoad();
    audio.reaches(20_000);

    audio.emit("error");
    audio.reaches(0);
    expect(player.state.get()).toMatchObject({
      failed: true,
      isPlaying: false,
    });
    expect(player.time.get()).toBe(20_000);

    audio.src = "";
    player.play();
    await settled();
    audio.emit("loadedmetadata");

    expect(audio.src).toBe("/one.mp3");
    expect(audio.currentTime).toBe(20);
    expect(player.state.get()).toMatchObject({
      failed: false,
      isPlaying: true,
    });
  });
});

describe("the end", () => {
  it("of a track goes on with the next", async () => {
    const { audio, player, openAndLoad } = setup();
    await openAndLoad();
    audio.play.mockClear();

    audio.emit("ended");

    expect(audio.src).toBe("/two.mp3");
    expect(audio.play).toHaveBeenCalledOnce();
    expect(player.time.get()).toBe(minute);
  });

  it("of a chapter stops there when the sleep timer says so", async () => {
    const { audio, player, openAndLoad } = setup();
    await openAndLoad();
    player.setSleep("chapter");
    audio.play.mockClear();

    audio.emit("ended");

    expect(audio.play).not.toHaveBeenCalled();
    expect(player.time.get()).toBe(minute);
    expect(player.state.get()).toMatchObject({ isPlaying: false, sleep: null });
  });

  it("of the book stops and saves it as heard; Play then starts over", async () => {
    const { audio, calls, player, savedPlaces, listenElsewhere, openAndLoad } =
      setup();
    calls.knownStatus.mockReturnValue("reading");
    listenElsewhere(2 * minute);
    await openAndLoad();

    audio.ended = true;
    audio.emit("pause");
    await settled();
    audio.emit("ended");
    await settled();

    expect(player.time.get()).toBe(detail.duration);
    expect(player.state.get().isPlaying).toBe(false);
    expect(savedPlaces()).toEqual([detail.duration]);
    expect(calls.logProgress.mock.calls[0]?.[0].time).toBe(detail.duration);

    player.play();
    await settled();
    expect(audio.src).toBe("/one.mp3");
    expect(player.time.get()).toBe(0);
  });
});

describe("closing", () => {
  it("saves the place, stops the audio and forgets the book", async () => {
    const { audio, player, storage, savedPlaces, openAndLoad } = setup();
    await openAndLoad();
    audio.reaches(20_000);

    await player.close();

    expect(savedPlaces()).toEqual([20_000]);
    expect(audio.src).toBe("");
    expect(player.state.get()).toMatchObject({
      loaded: null,
      isPlaying: false,
    });
    expect(storage.getItem(openKey)).toBeNull();
    await vi.advanceTimersByTimeAsync(5 * minute);
    expect(savedPlaces()).toEqual([20_000]);
  });

  it("the page saves the place and stops everything", async () => {
    const { audio, detach, savedPlaces, openAndLoad } = setup();
    await openAndLoad();
    audio.reaches(20_000);

    detach();
    await settled();

    expect(vi.getTimerCount()).toBe(0);
    expect(audio.src).toBe("");
    expect(savedPlaces()).toEqual([20_000]);
  });

  it("saves nothing for a book that is gone", async () => {
    const { audio, calls, player, openAndLoad } = setup();
    await openAndLoad();
    audio.reaches(20_000);

    await player.close({ save: false });
    await settled();

    expect(calls.savePlace).not.toHaveBeenCalled();
  });
});

describe("jumping to a bookmark", () => {
  it("starts ten seconds before it and keeps the way back until the next move", async () => {
    const { player, openAndLoad } = setup();
    await openAndLoad();
    player.seek(20_000);
    player.jumpToMark(70_000);
    expect(player.time.get()).toBe(60_000);
    expect(player.state.get().backTo).toBe(20_000);
    player.jumpToMark(5_000);
    expect(player.time.get()).toBe(0);
    expect(player.state.get().backTo).toBe(20_000);
    player.seek(30_000);
    expect(player.state.get().backTo).toBeNull();
  });
});

describe("moving back", () => {
  it("takes the progress along, once for a slider that was dragged", async () => {
    const { player, audio, calls, openAndLoad } = setup();
    await openAndLoad();
    audio.reaches(50_000);
    player.skipBack();
    player.seek(30_000, { save: false });
    player.seek(20_000, { save: false });
    player.save();
    const moved = { bookId: "b1", date: "2026-12-13", duration: 3 * minute };
    expect(calls.takeProgressBack.mock.calls).toEqual([
      [{ ...moved, from: 50_000, to: 35_000 }],
      [{ ...moved, from: 35_000, to: 20_000 }],
    ]);
  });

  it("does not for a bookmark, nor for a book started over from its end", async () => {
    const { player, calls, openAndLoad } = setup();
    await openAndLoad();
    player.seek(3 * minute);
    calls.takeProgressBack.mockClear();
    player.seek(0);
    player.jumpToMark(30_000);
    expect(calls.takeProgressBack).not.toHaveBeenCalled();
  });
});

describe("a place chosen outside of the player", () => {
  const audiobook = {
    id: book.id,
    duration: 3 * minute,
    audiobookFileId: fileId,
  };

  it("moves the book that is open, and the next play starts there", async () => {
    const { player, calls, savedPlaces, openAndLoad } = setup();
    await openAndLoad();
    player.moveBook(audiobook, 40_000);
    expect(player.time.get()).toBe(40_000);
    expect(savedPlaces()).toEqual([40_000]);
    await player.close();
    player.moveBook(audiobook, 20_000);
    await openAndLoad();
    expect(player.time.get()).toBe(20_000);
    expect(calls.takeProgressBack).not.toHaveBeenCalled();
  });
});

describe("counting the moves to another place", () => {
  it("counts them, but neither playing on nor a slider still being dragged", async () => {
    const { audio, player, openAndLoad } = setup();
    const moves = () => player.state.get().moves;
    await openAndLoad();
    audio.reaches(50_000);
    player.pause();
    await settled();
    await vi.advanceTimersByTimeAsync(20 * minute);
    player.play();
    await settled();
    expect(player.time.get()).toBe(35_000);
    audio.emit("ended");
    expect(audio.src).toBe("/two.mp3");
    player.seek(90_000, { save: false });
    expect(moves()).toBe(0);

    player.seek(90_000);
    expect(moves()).toBe(1);
    player.jumpToMark(70_000);
    expect(moves()).toBe(2);
  });
});

describe("playing from a line", () => {
  const other = { ...book, id: "b2" };

  it("starts two seconds before the line and keeps the way back", async () => {
    const { audio, player, openAndLoad } = setup();
    await openAndLoad();
    player.seek(20_000);

    await player.openAt(book, fileId, 70_000, 2_000);

    expect(player.time.get()).toBe(68_000);
    expect(player.state.get()).toMatchObject({
      backTo: 20_000,
      isPlaying: true,
    });
    expect(audio.src).toBe("/two.mp3");
  });

  it("starts a paused book again, whatever was heard elsewhere since", async () => {
    const { audio, player, listenElsewhere, openAndLoad } = setup();
    await openAndLoad();
    audio.reaches(20_000);
    player.toggle();
    await settled();
    await vi.advanceTimersByTimeAsync(minute);
    listenElsewhere(90_000);

    await player.openAt(book, fileId, 70_000, 2_000);
    await vi.advanceTimersByTimeAsync(newerPlaceWaitMs);
    audio.emit("loadedmetadata");

    expect(player.time.get()).toBe(68_000);
    expect(audio.currentTime).toBe(8);
    expect(audio.paused).toBe(false);
    expect(player.state.get().isPlaying).toBe(true);
  });

  it("opens a book that is not open", async () => {
    const { audio, player } = setup();

    await player.openAt(book, fileId, 70_000, 2_000);
    audio.emit("loadedmetadata");

    expect(player.time.get()).toBe(68_000);
    expect(audio.src).toBe("/two.mp3");
    expect(audio.currentTime).toBe(8);
    expect(player.state.get().isPlaying).toBe(true);
  });

  it("plays the line chosen last", async () => {
    const { player } = setup();

    const first = player.openAt(book, fileId, 70_000, 2_000);
    const second = player.openAt(other, "f2", 30_000, 2_000);
    await Promise.all([first, second]);

    expect(player.state.get().loaded?.fileId).toBe("f2");
    expect(player.time.get()).toBe(28_000);
  });

  it("plays the line chosen last in one book, however slow the first load is", async () => {
    const { calls, player } = setup();
    const slow = Promise.withResolvers<typeof detail>();
    calls.audiobook.mockReturnValueOnce(slow.promise);

    const first = player.openAt(book, fileId, 70_000, 2_000);
    await player.openAt(book, fileId, 30_000, 2_000);
    slow.resolve(detail);
    await first;

    expect(player.time.get()).toBe(28_000);
  });
});
