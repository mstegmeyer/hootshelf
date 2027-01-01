import {
  addSleep,
  type Timeline as CoreTimeline,
  chapterAt,
  markLeadMs,
  newerPlaceWaitMs,
  opensAt,
  parseOpenPlayer,
  placeAfterPause,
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
import type { PlayerSettingsStore } from "./player-settings";
import { hasPlayableAudioFile } from "./queries";
import {
  isNewerPlace,
  type OwnPlace,
  openKey,
  type PlayerBook,
  placeBody,
} from "./tracking";

/** Where the person last jumped to, kept so that it is known also after a reload. */
export const chosenKey = "player.chosen";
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
  /** The milliseconds a timer by the clock was set to, which its ring runs down. */
  sleepSpan: number;
  /** Where the person was before a jump to a bookmark, until the next move. */
  backTo: number | null;
  /** How often the person has moved to another place. */
  moves: number;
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
  settings: Pick<PlayerSettingsStore, "get" | "subscribe" | "change">;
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

function chosenPlace(storage: Pick<Storage, "getItem">, fileId: string) {
  const [file, at] = (storage.getItem(chosenKey) ?? "").split(" ");
  return file === fileId ? Number(at) : null;
}

const endOf = (timer: SleepTimer) =>
  timer?.kind === "time" ? timer.until : null;

/** What the audiobook player does, whatever shows it; `attach` gives it the audio element. */
export function createPlayer({
  calls,
  storage,
  settings,
  now,
  isOnline,
  showPosition,
}: Deps) {
  const state = createStore<PlayerState>({
    loaded: null,
    chapterIndex: undefined,
    isPlaying: false,
    rate: settings.get().rate,
    failed: false,
    sleep: null,
    sleepSpan: 0,
    backTo: null,
    moves: 0,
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
  /** When the audio stopped, or the place it is at was reached; `null` once that pause is over. */
  let pausedAt: number | null = null;
  /** The furthest place heard before going back after a pause: what is saved until it is passed. */
  let heardTo: number | null = null;
  /** Where a move began, while a slider is still being dragged. */
  let movedFrom: number | null = null;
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
    // A play still asking for a newer place has not been heard.
    if (!next && state.get().isPlaying && asking === null) pausedAt = now();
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
      () => void logProgress(placeHeard()),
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

  /** The place to keep: going back after a pause must not move it backwards. */
  const placeHeard = () => Math.max(time.get(), heardTo ?? 0);

  /** Where playing goes on from `place`, a little earlier after a pause. */
  const afterPause = (place: number) => {
    const { loaded } = state.get();
    const reachedAt = pausedAt;
    pausedAt = null;
    if (!loaded || reachedAt === null || !settings.get().rewind) return place;
    // A place the person chose plays from exactly there.
    if (place === chosenPlace(storage, loaded.fileId)) return place;
    const { start } = chapterAt(loaded.line, place);
    const from = placeAfterPause({
      reachedAt,
      now: now(),
      place,
      floor: start,
    });
    if (from < place) heardTo = Math.max(place, heardTo ?? 0);
    return from;
  };

  /** Saves the place and today's progress, and waits for both. */
  const flush = async () => {
    if (untouched) return;
    const at = placeHeard();
    await Promise.all([savePlace(at), logProgress(at)]);
  };

  /** Saves the place now. */
  const save = () => void savePlace(placeHeard());

  const move = (target: number, options?: { save?: boolean }) => {
    const { loaded, isPlaying, sleep } = state.get();
    if (!loaded) return;
    const { line } = loaded;
    asking = null;
    untouched = false;
    update({ backTo: null });
    if (isPlaying) pausedAt = null;
    const place = Math.round(Math.min(Math.max(target, 0), line.duration));
    const atEnd = place >= line.duration;
    // Going back by hand moves the saved place too.
    if (place < time.get()) heardTo = null;
    storage.setItem(chosenKey, `${loaded.fileId} ${place}`);
    setSleepTimer(sleepAfterMove(sleep, line, place));
    setTime(place);
    const { index, offset } = trackAt(line, place);
    goTo(index, offset, isPlaying && !atEnd);
    if (atEnd && isPlaying) {
      audio?.pause();
      setPlaying(false);
    }
    if (options?.save === false) return;
    update({ moves: state.get().moves + 1 });
    save();
  };

  const takeProgressBack = () => {
    const { loaded } = state.get();
    const from = movedFrom;
    movedFrom = null;
    // Started over from its end, the book has been heard all the same.
    if (!loaded || from === null || from >= loaded.line.duration) return;
    const to = time.get();
    if (to >= from) return;
    const { book, line } = loaded;
    const date = todayIso(new Date(now()));
    void calls
      .takeProgressBack({
        ...{ bookId: book.id, date, from, to },
        duration: line.duration,
      })
      .catch(() => {});
  };

  /**
   * Moves to a time, and the progress with it; `save: false` while a scrubber
   * is still being dragged.
   */
  const seek = (target: number, options?: { save?: boolean }) => {
    movedFrom ??= placeHeard();
    move(target, options);
    if (options?.save !== false) takeProgressBack();
  };

  /** Takes an audiobook to a place chosen outside of the player, open or not. */
  const moveBook = (
    book: {
      id: string;
      duration: number | null;
      audiobookFileId: string | null;
    },
    at: number,
  ) => {
    if (state.get().loaded?.book.id === book.id) {
      move(at);
      return;
    }
    const { audiobookFileId: fileId, duration } = book;
    if (!fileId || !duration) return;
    storage.setItem(chosenKey, `${fileId} ${at}`);
    const body = placeBody(at, duration, now());
    void calls.savePlace({ fileId, body }).catch(() => {});
  };

  /** Goes a little before a bookmark's moment. */
  const jumpToMark = (at: number, leadMs = markLeadMs) => {
    const from = state.get().backTo ?? time.get();
    move(at - leadMs);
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
        heardTo = null;
        storage.removeItem(chosenKey);
        const opened = opensAt(line, stored, null);
        pausedAt = opened === stored ? reachedAt : null;
        const place = afterPause(opened);
        setSleepTimer(sleepAfterMove(state.get().sleep, line, place));
        setTime(place);
        const { index, offset } = trackAt(line, place);
        goTo(index, offset, true);
      } else if (time.get() >= line.duration) {
        pausedAt = null;
        heardTo = null;
        setTime(0);
        goTo(0, 0, true);
      } else {
        const at = time.get();
        const from = afterPause(at);
        if (from === at && trackIndex >= 0) {
          playAudio();
          return;
        }
        setTime(from);
        const { index, offset } = trackAt(line, from);
        goTo(index, offset, true);
      }
    });
  };

  const pause = () => {
    audio?.pause();
    setPlaying(false);
    asking = null;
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

  /**
   * `autoplay: false` opens it paused, as when it comes back after a reload.
   * False when something else was opened or closed before this one was there.
   */
  const open = async (
    book: PlayerBook,
    fileId: string,
    options?: { autoplay?: boolean },
  ): Promise<boolean> => {
    const seq = ++openSeq;
    const autoplay = options?.autoplay !== false;
    const before = state.get();
    if (before.loaded?.fileId === fileId) {
      if (autoplay && !before.isPlaying) play();
      return true;
    }
    const [detail, position, reading] = await Promise.all([
      calls.audiobook(fileId),
      calls.place(fileId),
      calls.reading(book.id),
    ]);
    if (openSeq !== seq) return false;
    const line: Timeline = {
      duration: detail.duration,
      tracks: detail.tracks,
      chapters: detail.chapters,
    };
    const stored = position ? Number(position.locator) : null;
    const start = opensAt(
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
    heardTo = null;
    pausedAt = position && start === stored ? position.reachedAt : null;
    const from = autoplay ? afterPause(start) : start;
    setTime(from);
    const { index, offset } = trackAt(line, from);
    goTo(index, offset, autoplay);
    setPlaying(autoplay);
    return true;
  };

  /** Opens the audiobook if it is not open and plays from `leadMs` before `at`. */
  const openAt = async (
    book: PlayerBook,
    fileId: string,
    at: number,
    leadMs: number,
  ) => {
    const opening = open(book, fileId);
    // Not `loaded`: a slower, older load of the same book would jump too.
    const seq = openSeq;
    await opening;
    if (openSeq === seq) jumpToMark(at, leadMs);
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

  /** Plays at a speed without keeping it, as while a slider is dragged. */
  const previewRate = (rate: number) => {
    if (rate === state.get().rate) return;
    update({ rate });
    applyRate();
    const { loaded } = state.get();
    if (loaded) showPosition(loaded.line.duration, time.get(), rate);
  };

  const followRate = () => previewRate(settings.get().rate);

  const setSleep = (choice: SleepChoice) => {
    const { loaded } = state.get();
    if (!loaded) return;
    update({ sleepSpan: typeof choice === "number" ? choice * 60_000 : 0 });
    setSleepTimer(sleepFor(choice, now(), loaded.line, time.get()));
  };

  const addSleepMinutes = (minutes: number) => {
    const { sleep, sleepSpan } = state.get();
    if (sleep?.kind !== "time") return;
    update({ sleepSpan: sleepSpan + minutes * 60_000 });
    setSleepTimer(addSleep(sleep, minutes, now()));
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
    const { loaded, isPlaying } = state.get();
    // Paused again before the browser reported the start.
    if (!loaded || audio?.paused) return;
    untouched = false;
    setPlaying(true);
    if (isPlaying || pendingOffset !== null) return;
    // Started by the element itself: go back as a pressed Play does.
    const at = time.get();
    const from = afterPause(at);
    if (from === at) return;
    setTime(from);
    const { index, offset } = trackAt(loaded.line, from);
    goTo(index, offset, true);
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
    followRate();
    const unfollow = settings.subscribe(followRate);
    for (const [event, listener] of listeners) {
      element.addEventListener(event, listener);
    }
    return () => {
      unfollow();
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
    openAt,
    close,
    flush,
    play,
    pause,
    toggle: () => (state.get().isPlaying ? pause() : play()),
    seek,
    moveBook,
    jumpToMark,
    /** Saves the place a scrubber was dragged to. */
    save: () => {
      save();
      takeProgressBack();
    },
    skipBack: () => seek(time.get() - settings.get().skipBack * 1000),
    skipForward: () => seek(time.get() + settings.get().skipForward * 1000),
    jumpToChapter: (index: number) =>
      seek(state.get().loaded?.line.chapters[index]?.start ?? 0),
    setSleep,
    addSleepMinutes,
    previewRate,
  };
}

export type PlayerController = ReturnType<typeof createPlayer>;
