import {
  type Timeline as CoreTimeline,
  chapterAt,
  markLeadMs,
  newerPlaceWaitMs,
  opensAt,
  parseOpenPlayer,
  type SleepChoice,
  type SleepTimer,
  sleepAfterMove,
  sleepDue,
  sleepFor,
  timeOf,
  todayIso,
  trackAt,
} from "@hootshelf/core";
import {
  entryIdFor,
  type StorageReadWrite,
  shouldLogProgress,
} from "../reading/tracking";
import type { PlayerCalls } from "./player-calls";
import { hasPlayableAudioFile } from "./queries";
import {
  isNewerPlace,
  type OwnPlace,
  openKey,
  type PlayerBook,
  placeBody,
} from "./tracking";

export const backMs = 15_000;
export const forwardMs = 30_000;
export const speeds = [0.75, 1, 1.25, 1.5, 1.75, 2];
const rateKey = "player.rate";
const placeEveryMs = 30_000;
const progressEveryMs = 60_000;

/** The book's line of time with each track's address. */
type Timeline = CoreTimeline<CoreTimeline["tracks"][number] & { url: string }>;

export type PlayerState = {
  /** What is open, `null` while there is no bar. */
  loaded: { book: PlayerBook; fileId: string; line: Timeline } | null;
  chapterIndex: number | undefined;
  isPlaying: boolean;
  rate: number;
  failed: boolean;
  /** The sleep timer that will pause the audio, if one runs. */
  sleep: SleepTimer;
  /** Where the person was before a jump to a bookmark, until the next move. */
  backTo: number | null;
};

type AudioElement = Pick<
  HTMLAudioElement,
  | "src"
  | "currentTime"
  | "paused"
  | "ended"
  | "playbackRate"
  | "defaultPlaybackRate"
  | "play"
  | "pause"
  | "load"
  | "removeAttribute"
  | "addEventListener"
  | "removeEventListener"
>;

type Deps = {
  calls: PlayerCalls;
  storage: StorageReadWrite;
  /** The clock, in milliseconds. */
  now(): number;
  isOnline(): boolean;
  /** Told where the audio is, for the system's now-playing display. */
  showPosition(duration: number, time: number, rate: number): void;
};

function createStore<T>(initial: T) {
  let current = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    set: (next: T) => {
      if (current === next) return;
      current = next;
      for (const listener of listeners) listener();
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

function storedRate(storage: Pick<Storage, "getItem">) {
  const rate = Number(storage.getItem(rateKey));
  return speeds.includes(rate) ? rate : 1;
}

const endOf = (timer: SleepTimer) =>
  timer?.kind === "time" ? timer.until : null;

/** What the audiobook player does, whatever shows it; `attach` gives it the audio element. */
export function createPlayer({
  calls,
  storage,
  now,
  isOnline,
  showPosition,
}: Deps) {
  const state = createStore<PlayerState>({
    loaded: null,
    chapterIndex: undefined,
    isPlaying: false,
    rate: storedRate(storage),
    failed: false,
    sleep: null,
    backTo: null,
  });
  /** The place on the book's line, in milliseconds; apart from the state because it changes all the time. */
  const time = createStore(0);

  let audio: AudioElement | null = null;
  let trackIndex = -1;
  /** The offset to jump to once the track just chosen has loaded. */
  let pendingOffset: number | null = null;
  let lastLogged: number | null = null;
  let openSeq = 0;
  /** Brought back after a reload and not played or moved since: nothing to save. */
  let untouched = false;
  let ownPlace: OwnPlace | null = null;
  let saving: Promise<void> = Promise.resolve();
  /** The play that waits to hear of a newer place, until something else happens. */
  let asking: object | null = null;
  let wasPlaying = false;
  let placeTimer: ReturnType<typeof setInterval> | undefined;
  let progressTimer: ReturnType<typeof setInterval> | undefined;
  let sleepTimer: ReturnType<typeof setTimeout> | undefined;

  const update = (change: Partial<PlayerState>) => {
    const before = state.get();
    const keys = Object.keys(change) as (keyof PlayerState)[];
    if (keys.some((key) => change[key] !== before[key])) {
      state.set({ ...before, ...change });
    }
  };

  const setTime = (next: number) => {
    time.set(next);
    const { loaded, rate } = state.get();
    update({
      chapterIndex: loaded ? chapterAt(loaded.line, next).index : undefined,
    });
    if (loaded) showPosition(loaded.line.duration, next, rate);
  };

  /** A timer in minutes pauses when its moment comes, even if no audio arrives. */
  const setSleepTimer = (next: SleepTimer) => {
    const before = endOf(state.get().sleep);
    const until = endOf(next);
    update({ sleep: next });
    if (until === before) return;
    clearTimeout(sleepTimer);
    if (until === null) return;
    sleepTimer = setTimeout(
      () => sleepIfDue(time.get()),
      Math.max(0, until - now()),
    );
  };

  const stopTimers = () => {
    clearInterval(placeTimer);
    clearInterval(progressTimer);
  };

  const setPlaying = (next: boolean) => {
    update({ isPlaying: next });
    // A play that the browser refuses at once was none and saves nothing.
    queueMicrotask(playingChanged);
  };

  const playingChanged = () => {
    const { isPlaying } = state.get();
    if (!audio || isPlaying === wasPlaying) return;
    wasPlaying = isPlaying;
    stopTimers();
    if (!isPlaying) {
      void flush();
      return;
    }
    placeTimer = setInterval(save, placeEveryMs);
    progressTimer = setInterval(
      () => void logProgress(time.get()),
      progressEveryMs,
    );
  };

  const applyRate = () => {
    if (!audio) return;
    const { rate } = state.get();
    audio.defaultPlaybackRate = rate;
    audio.playbackRate = rate;
  };

  const playAudio = () => {
    audio?.play().catch((error: unknown) => {
      // A load that replaces this one aborts it; only a refusal stops us.
      if (error instanceof DOMException && error.name === "AbortError") return;
      setPlaying(false);
    });
  };

  const goTo = (index: number, offset: number, play: boolean) => {
    const track = state.get().loaded?.line.tracks[index];
    if (!audio || !track) return;
    if (trackIndex === index) {
      if (pendingOffset !== null) pendingOffset = offset;
      else audio.currentTime = offset / 1000;
    } else {
      trackIndex = index;
      pendingOffset = offset;
      audio.src = track.url;
      applyRate();
    }
    if (play) playAudio();
  };

  const savePlace = (at: number): Promise<void> => {
    const { loaded } = state.get();
    if (!loaded) return Promise.resolve();
    const { fileId, line } = loaded;
    // Not moved since: a paused player must not outdate a place saved on
    // another device. One that failed to send keeps the time it was reached.
    const last = ownPlace;
    if (last?.time === at && last.sent) return Promise.resolve();
    const own =
      last?.time === at
        ? last
        : {
            time: at,
            reachedAt: now(),
            sent: false,
            revision: last?.revision ?? 0,
          };
    ownPlace = own;
    const body = placeBody(at, line.duration, own.reachedAt);
    saving = calls
      .savePlace({ fileId, body })
      .then((stored) => {
        if (!stored) return;
        own.sent = true;
        // The server may have kept a newer place from another device instead.
        if (stored.locator === body.locator) own.revision = stored.revision;
      })
      .catch(() => {});
    return saving;
  };

  /** The place saved on another device since this player's own, if the server names one soon. */
  const newerPlace = async (fileId: string) => {
    if (!isOnline()) return null;
    const asked = saving
      .then(() => calls.place(fileId, { retry: false }))
      .catch(() => null);
    const waited = new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), newerPlaceWaitMs),
    );
    const stored = await Promise.race([asked, waited]);
    if (!stored || !ownPlace || !isNewerPlace(stored, ownPlace)) return null;
    return Number.isFinite(Number(stored.locator)) ? stored : null;
  };

  /** One entry a day, raised as the listening goes on; only while reading the book. */
  const logProgress = (at: number): Promise<void> => {
    const bookId = state.get().loaded?.book.id;
    if (
      bookId === undefined ||
      !shouldLogProgress(calls.knownStatus(bookId), at, lastLogged)
    ) {
      return Promise.resolve();
    }
    const date = todayIso(new Date(now()));
    const id = entryIdFor(storage, "playerEntry", bookId, date);
    lastLogged = at;
    return calls.logProgress({ bookId, date, time: at, id }).catch(() => {});
  };

  /** Saves the place and today's progress, and waits for both. */
  const flush = async () => {
    if (untouched) return;
    const at = time.get();
    await Promise.all([savePlace(at), logProgress(at)]);
  };

  /** Saves the place now. */
  const save = () => void savePlace(time.get());

  /** Moves to a time; `save: false` while a scrubber is still being dragged. */
  const seek = (target: number, options?: { save?: boolean }) => {
    const { loaded, isPlaying, sleep } = state.get();
    if (!loaded) return;
    const { line } = loaded;
    asking = null;
    untouched = false;
    update({ backTo: null });
    const place = Math.round(Math.min(Math.max(target, 0), line.duration));
    const atEnd = place >= line.duration;
    setSleepTimer(sleepAfterMove(sleep, line, place));
    setTime(place);
    const { index, offset } = trackAt(line, place);
    goTo(index, offset, isPlaying && !atEnd);
    if (atEnd && isPlaying) {
      audio?.pause();
      setPlaying(false);
    }
    if (options?.save !== false) void savePlace(place);
  };

  /** Goes a little before a bookmark's moment. */
  const jumpToMark = (at: number) => {
    const from = state.get().backTo ?? time.get();
    seek(at - markLeadMs);
    update({ backTo: from });
  };

  /** Plays on, from a newer place when the person listened on elsewhere since. */
  const play = () => {
    const { loaded } = state.get();
    if (!loaded) return;
    const { fileId, line } = loaded;
    update({ failed: false });
    setPlaying(true);
    const own = {};
    asking = own;
    void newerPlace(fileId).then((newer) => {
      if (asking !== own) return;
      asking = null;
      untouched = false;
      if (newer) {
        const { reachedAt, revision } = newer;
        const stored = Number(newer.locator);
        ownPlace = { time: stored, reachedAt, sent: true, revision };
        const place = opensAt(line, stored, null);
        setSleepTimer(sleepAfterMove(state.get().sleep, line, place));
        setTime(place);
        const { index, offset } = trackAt(line, place);
        goTo(index, offset, true);
      } else if (time.get() >= line.duration) {
        setTime(0);
        goTo(0, 0, true);
      } else if (trackIndex < 0) {
        const { index, offset } = trackAt(line, time.get());
        goTo(index, offset, true);
      } else {
        playAudio();
      }
    });
  };

  const pause = () => {
    asking = null;
    audio?.pause();
    setPlaying(false);
  };

  const stopAudio = () => {
    asking = null;
    if (!audio) return;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    trackIndex = -1;
    pendingOffset = null;
  };

  /** `save: false` drops the unsaved place, for a book that is gone. */
  const close = (options?: { save?: boolean }): Promise<void> => {
    openSeq++;
    const flushed = options?.save === false ? Promise.resolve() : flush();
    untouched = false;
    storage.removeItem(openKey);
    stopAudio();
    setSleepTimer(null);
    update({ loaded: null, failed: false, backTo: null });
    setPlaying(false);
    setTime(0);
    return flushed;
  };

  /** `autoplay: false` opens it paused, as when it comes back after a reload. */
  const open = async (
    book: PlayerBook,
    fileId: string,
    options?: { fromStart?: boolean; autoplay?: boolean },
  ): Promise<void> => {
    const seq = ++openSeq;
    const autoplay = options?.autoplay !== false;
    const before = state.get();
    if (before.loaded?.fileId === fileId) {
      if (autoplay && !before.isPlaying) play();
      return;
    }
    const [detail, position, reading] = await Promise.all([
      calls.audiobook(fileId),
      calls.place(fileId),
      calls.reading(book.id),
    ]);
    if (openSeq !== seq) return;
    const line: Timeline = {
      duration: detail.duration,
      tracks: detail.tracks,
      chapters: detail.chapters,
    };
    const stored = position ? Number(position.locator) : null;
    const start = options?.fromStart
      ? 0
      : opensAt(
          line,
          Number.isFinite(stored) ? stored : null,
          reading.current?.time ?? null,
        );

    if (state.get().loaded) void flush();
    stopAudio();
    ownPlace = {
      time: stored,
      reachedAt: position?.reachedAt ?? 0,
      sent: true,
      revision: position?.revision ?? 0,
    };
    storage.setItem(openKey, JSON.stringify({ book, fileId }));
    lastLogged = null;
    setSleepTimer(null);
    untouched = !autoplay;
    update({ loaded: { book, fileId, line }, failed: false, backTo: null });
    setTime(start);
    const { index, offset } = trackAt(line, start);
    goTo(index, offset, autoplay);
    setPlaying(autoplay);
  };

  /** Brings back what was open before a reload, paused: playing needs a gesture. */
  const restore = async () => {
    const storedOpen = () =>
      parseOpenPlayer(storage.getItem(openKey), "coverUrl");
    const stored = storedOpen();
    if (!stored) {
      storage.removeItem(openKey);
      return;
    }
    const forget = () => {
      if (!state.get().loaded && storedOpen()?.fileId === stored.fileId) {
        storage.removeItem(openKey);
      }
    };
    const seq = openSeq;
    try {
      const { files } = await calls.book(stored.book.id);
      if (openSeq !== seq) return;
      if (!hasPlayableAudioFile(files, stored.fileId)) {
        forget();
        return;
      }
      await open(stored.book, stored.fileId, { autoplay: false });
    } catch {
      forget();
    }
  };

  const setRate = (rate: number) => {
    storage.setItem(rateKey, String(rate));
    update({ rate });
    applyRate();
    const { loaded } = state.get();
    if (loaded) showPosition(loaded.line.duration, time.get(), rate);
  };

  const setSleep = (choice: SleepChoice) => {
    const { loaded } = state.get();
    if (!loaded) return;
    setSleepTimer(sleepFor(choice, now(), loaded.line, time.get()));
  };

  /** Pauses when the timer has run out; whether it did. */
  const sleepIfDue = (at: number) => {
    if (!sleepDue(state.get().sleep, now(), at)) return false;
    setSleepTimer(null);
    pause();
    return true;
  };

  const onTimeUpdate = () => {
    const { loaded } = state.get();
    // Not playing, the time we set is the truth: the element may clamp it.
    if (!audio || !loaded || audio.paused || pendingOffset !== null) return;
    const at = Math.round(
      timeOf(loaded.line, trackIndex, audio.currentTime * 1000),
    );
    setTime(at);
    sleepIfDue(at);
  };

  const onLoadedMetadata = () => {
    if (!audio) return;
    applyRate();
    if (pendingOffset !== null) {
      audio.currentTime = pendingOffset / 1000;
      pendingOffset = null;
    }
  };

  const onEnded = () => {
    const { loaded } = state.get();
    if (!loaded) return;
    const { line } = loaded;
    if (trackIndex < line.tracks.length - 1) {
      const next = trackIndex + 1;
      const at = timeOf(line, next, 0);
      setTime(at);
      goTo(next, 0, !sleepIfDue(at));
      return;
    }
    setSleepTimer(null);
    setTime(line.duration);
    setPlaying(false);
  };

  const onError = () => {
    if (!state.get().loaded) return;
    // The element keeps the error: the next play or seek loads the track again.
    // Paused, so that a late time update is not counted without a track.
    audio?.pause();
    trackIndex = -1;
    update({ failed: true });
    setPlaying(false);
  };

  // Whatever the element does itself, such as a media key pausing it.
  const onPlay = () => {
    // Paused again before the browser reported the start.
    if (!state.get().loaded || audio?.paused) return;
    untouched = false;
    setPlaying(true);
  };
  const onPause = () => {
    if (
      audio &&
      !audio.ended &&
      pendingOffset === null &&
      // The event of the pause before this play.
      asking === null
    ) {
      setPlaying(false);
    }
  };

  /** Plays through this element until the function it returns is called, which saves the place. */
  const attach = (element: AudioElement) => {
    const listeners = Object.entries({
      timeupdate: onTimeUpdate,
      loadedmetadata: onLoadedMetadata,
      ended: onEnded,
      error: onError,
      play: onPlay,
      pause: onPause,
    });
    audio = element;
    for (const [event, listener] of listeners) {
      element.addEventListener(event, listener);
    }
    return () => {
      void flush();
      stopTimers();
      clearTimeout(sleepTimer);
      for (const [event, listener] of listeners) {
        element.removeEventListener(event, listener);
      }
      stopAudio();
      audio = null;
    };
  };

  return {
    state,
    time,
    attach,
    restore,
    open,
    close,
    flush,
    play,
    pause,
    toggle: () => (state.get().isPlaying ? pause() : play()),
    seek,
    jumpToMark,
    save,
    skip: (ms: number) => seek(time.get() + ms),
    jumpToChapter: (index: number) =>
      seek(state.get().loaded?.line.chapters[index]?.start ?? 0),
    setRate,
    setSleep,
  };
}

export type PlayerController = ReturnType<typeof createPlayer>;
