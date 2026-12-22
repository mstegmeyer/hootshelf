import {
  type Timeline as CoreTimeline,
  chapterAt,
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
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { api, unwrap } from "../../lib/api";
import { bookQuery } from "../books/queries";
import { myReadingQuery, refreshReading } from "../reading/queries";
import {
  entryIdFor,
  ignoreUnlessUnauthorized,
  pruneEntryKeys,
  shouldLogProgress,
} from "../reading/tracking";
import { audiobookQuery, hasPlayableAudioFile, positionQuery } from "./queries";
import {
  isNewerPlace,
  type OwnPlace,
  openKey,
  type PlayerBook,
  placeBody,
  seekTimeToMs,
  syncPositionState,
} from "./tracking";

export const backMs = 15_000;
export const forwardMs = 30_000;
export const speeds = [0.75, 1, 1.25, 1.5, 1.75, 2];
const rateKey = "player.rate";
const placeEveryMs = 30_000;
const progressEveryMs = 60_000;

/** Sent with `keepalive` so that it still goes out when the page is closing. */
const lasting = { init: { keepalive: true } };

export type { PlayerBook };

/** The book's line of time with each track's address. */
type Timeline = CoreTimeline<CoreTimeline["tracks"][number] & { url: string }>;

type Loaded = { book: PlayerBook; fileId: string; line: Timeline };

type Player = {
  /** What is open, `null` while there is no bar. */
  playing: { bookId: string; fileId: string } | null;
  book: PlayerBook | null;
  line: Timeline | null;
  isPlaying: boolean;
  rate: number;
  failed: boolean;
  /** The sleep timer that will pause the audio, if one runs. */
  sleep: SleepTimer;
  open(
    book: PlayerBook,
    fileId: string,
    /** `autoplay: false` opens it paused, as when it comes back after a reload. */
    options?: { fromStart?: boolean; autoplay?: boolean },
  ): Promise<void>;
  /** `save: false` drops the unsaved place, for a book that is gone. */
  close(options?: { save?: boolean }): Promise<void>;
  /** Saves the place and today's progress, and waits for both. */
  flush(): Promise<void>;
  toggle(): void;
  /** Moves to a time; `save: false` while a scrubber is still being dragged. */
  seek(time: number, options?: { save?: boolean }): void;
  /** Saves the place now. */
  save(): void;
  skip(ms: number): void;
  jumpToChapter(index: number): void;
  setRate(rate: number): void;
  setSleep(choice: SleepChoice): void;
};

type TimeStore = {
  get(): number;
  set(next: number): void;
  subscribe(listener: () => void): () => void;
};

function createTimeStore(): TimeStore {
  let current = 0;
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    set: (next) => {
      if (current === next) return;
      current = next;
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

const PlayerContext = createContext<Player | null>(null);
const PlayerTimeContext = createContext<TimeStore | null>(null);

export function usePlayer() {
  const player = useContext(PlayerContext);
  if (!player) throw new Error("usePlayer needs a PlayerProvider");
  return player;
}

/** The place on the book's line, in milliseconds; updates without re-rendering other controls. */
export function usePlayerTime() {
  const store = useContext(PlayerTimeContext);
  if (!store) throw new Error("usePlayerTime needs a PlayerProvider");
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

function storedRate() {
  const rate = Number(localStorage.getItem(rateKey));
  return speeds.includes(rate) ? rate : 1;
}

function mediaSessionOf() {
  return "mediaSession" in navigator ? navigator.mediaSession : undefined;
}

/** Owns the one audio element of the app and the state of what it plays. */
export function PlayerProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const audioRef = useRef<HTMLAudioElement>(null);
  const [timeStore] = useState(createTimeStore);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [chapterIndex, setChapterIndex] = useState<number | undefined>();
  const [isPlaying, setPlaying] = useState(false);
  const [rate, setRateState] = useState(storedRate);
  const [failed, setFailed] = useState(false);
  const [sleep, setSleepState] = useState<SleepTimer>(null);

  const loadedRef = useRef<Loaded | null>(null);
  const trackRef = useRef(-1);
  /** The offset to jump to once the track just chosen has loaded. */
  const pendingRef = useRef<number | null>(null);
  const playingRef = useRef(false);
  const rateRef = useRef(rate);
  const timeRef = useRef(0);
  const sleepRef = useRef<SleepTimer>(null);
  const loggedRef = useRef<number | null>(null);
  const openSeqRef = useRef(0);
  /** Brought back after a reload and not played or moved since: nothing to save. */
  const untouchedRef = useRef(false);
  const ownPlaceRef = useRef<OwnPlace | null>(null);
  const savingRef = useRef<Promise<void>>(Promise.resolve());
  /** The play that waits to hear of a newer place, until something else happens. */
  const askingRef = useRef<object | null>(null);

  // Keep the playing book's reading status subscribed so navigating away from
  // /books/$bookId does not let TanStack Query GC it and halt progress logging.
  const loadedBookId = loaded?.book.id;
  useQuery({
    ...myReadingQuery(loadedBookId ?? ""),
    enabled: loadedBookId !== undefined,
  });

  useEffect(() => {
    pruneEntryKeys(localStorage, "playerEntry", todayIso());
  }, []);

  const setTimeNow = (next: number) => {
    timeRef.current = next;
    timeStore.set(next);
    const current = loadedRef.current;
    if (current) {
      const nextChapter = chapterAt(current.line, next).index;
      setChapterIndex((prev) => (prev === nextChapter ? prev : nextChapter));
      syncPositionState(
        mediaSessionOf(),
        current.line.duration,
        next,
        rateRef.current,
      );
    } else {
      setChapterIndex(undefined);
    }
  };

  const setSleepNow = (next: SleepTimer) => {
    sleepRef.current = next;
    setSleepState(next);
  };

  const setPlayingNow = (next: boolean) => {
    playingRef.current = next;
    setPlaying(next);
  };

  const applyRate = () => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.defaultPlaybackRate = rateRef.current;
    audio.playbackRate = rateRef.current;
  };

  const playAudio = () => {
    audioRef.current?.play().catch((error: unknown) => {
      // A load that replaces this one aborts it; only a refusal stops us.
      if (error instanceof DOMException && error.name === "AbortError") return;
      setPlayingNow(false);
    });
  };

  const goTo = (index: number, offset: number, play: boolean) => {
    const audio = audioRef.current;
    const track = loadedRef.current?.line.tracks[index];
    if (!audio || !track) return;
    if (trackRef.current === index) {
      if (pendingRef.current !== null) pendingRef.current = offset;
      else audio.currentTime = offset / 1000;
    } else {
      trackRef.current = index;
      pendingRef.current = offset;
      audio.src = track.url;
      applyRate();
    }
    if (play) playAudio();
  };

  const savePlaceMutation = useMutation({
    mutationFn: async ({
      fileId,
      body,
    }: {
      fileId: string;
      body: ReturnType<typeof placeBody>;
    }) => {
      try {
        const position = await unwrap(
          api.reading.positions[":fileId"].$put(
            { param: { fileId }, json: body },
            lasting,
          ),
        );
        queryClient.setQueryData(positionQuery(fileId).queryKey, position);
        return position;
      } catch (error) {
        ignoreUnlessUnauthorized(error);
      }
    },
  });

  const logProgressMutation = useMutation({
    mutationFn: async ({
      bookId,
      date,
      time,
      id,
    }: {
      bookId: string;
      date: string;
      time: number;
      id: string;
    }) => {
      try {
        await unwrap(
          api.reading.books[":bookId"].progress.$post(
            {
              param: { bookId },
              json: { date, time, id, automatic: true },
            },
            lasting,
          ),
        );
      } catch (error) {
        // A refusal is expected, for example after the status changed.
        ignoreUnlessUnauthorized(error);
      }
      void refreshReading(queryClient);
    },
  });

  const savePlace = (at: number): Promise<void> => {
    const current = loadedRef.current;
    if (!current) return Promise.resolve();
    const { fileId, line } = current;
    // Not moved since: a paused player must not outdate a place saved on
    // another device. One that failed to send keeps the time it was reached.
    const last = ownPlaceRef.current;
    if (last?.time === at && last.sent) return Promise.resolve();
    const own =
      last?.time === at
        ? last
        : {
            time: at,
            reachedAt: Date.now(),
            sent: false,
            revision: last?.revision ?? 0,
          };
    ownPlaceRef.current = own;
    savingRef.current = savePlaceMutation
      .mutateAsync({
        fileId,
        body: placeBody(at, line.duration, own.reachedAt),
      })
      .then((stored) => {
        if (!stored) return;
        own.sent = true;
        own.revision = stored.revision;
      })
      .catch(() => {});
    return savingRef.current;
  };

  /** The place saved on another device since this player's own, if the server names one soon. */
  const newerPlace = async (fileId: string) => {
    if (!navigator.onLine) return null;
    const asked = savingRef.current
      .then(() =>
        queryClient.fetchQuery({
          ...positionQuery(fileId),
          staleTime: 0,
          retry: false,
        }),
      )
      .catch(() => null);
    const waited = new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), newerPlaceWaitMs),
    );
    const stored = await Promise.race([asked, waited]);
    const own = ownPlaceRef.current;
    if (!stored || !own || !isNewerPlace(stored, own)) return null;
    return Number.isFinite(Number(stored.locator)) ? stored : null;
  };

  /** One entry a day, raised as the listening goes on; only while reading the book. */
  const logProgress = (at: number): Promise<void> => {
    const current = loadedRef.current;
    if (!current) return Promise.resolve();
    const { book } = current;
    const status = queryClient.getQueryData(myReadingQuery(book.id).queryKey)
      ?.current?.status;
    if (!shouldLogProgress(status, at, loggedRef.current)) {
      return Promise.resolve();
    }
    const date = todayIso();
    const id = entryIdFor(localStorage, "playerEntry", book.id, date);
    loggedRef.current = at;
    return logProgressMutation
      .mutateAsync({ bookId: book.id, date, time: at, id })
      .catch(() => {});
  };

  const flush = (at = timeRef.current): Promise<void> =>
    untouchedRef.current
      ? Promise.resolve()
      : Promise.all([savePlace(at), logProgress(at)]).then(() => {});

  const seek: Player["seek"] = (target, options) => {
    const current = loadedRef.current;
    if (!current) return;
    askingRef.current = null;
    untouchedRef.current = false;
    const place = Math.round(
      Math.min(Math.max(target, 0), current.line.duration),
    );
    const atEnd = place >= current.line.duration;
    setSleepNow(sleepAfterMove(sleepRef.current, current.line, place));
    setTimeNow(place);
    const { index, offset } = trackAt(current.line, place);
    goTo(index, offset, playingRef.current && !atEnd);
    if (atEnd && playingRef.current) {
      audioRef.current?.pause();
      setPlayingNow(false);
    }
    if (options?.save !== false) void savePlace(place);
  };

  /** Plays on, from a newer place when the person listened on elsewhere since. */
  const play = () => {
    const current = loadedRef.current;
    if (!current) return;
    const { fileId, line } = current;
    setFailed(false);
    setPlayingNow(true);
    const own = {};
    askingRef.current = own;
    void newerPlace(fileId).then((newer) => {
      if (askingRef.current !== own) return;
      askingRef.current = null;
      untouchedRef.current = false;
      if (newer) {
        const { reachedAt, revision } = newer;
        const time = Number(newer.locator);
        ownPlaceRef.current = { time, reachedAt, sent: true, revision };
        const place = opensAt(line, time, null);
        setSleepNow(sleepAfterMove(sleepRef.current, line, place));
        setTimeNow(place);
        const { index, offset } = trackAt(line, place);
        goTo(index, offset, true);
      } else if (timeRef.current >= line.duration) {
        setTimeNow(0);
        goTo(0, 0, true);
      } else if (trackRef.current < 0) {
        const { index, offset } = trackAt(line, timeRef.current);
        goTo(index, offset, true);
      } else {
        playAudio();
      }
    });
  };

  const pause = () => {
    askingRef.current = null;
    audioRef.current?.pause();
    setPlayingNow(false);
  };

  const stopAudio = () => {
    askingRef.current = null;
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    trackRef.current = -1;
    pendingRef.current = null;
  };

  const close: Player["close"] = (options) => {
    openSeqRef.current++;
    const flushed = options?.save === false ? Promise.resolve() : flush();
    untouchedRef.current = false;
    localStorage.removeItem(openKey);
    stopAudio();
    setSleepNow(null);
    loadedRef.current = null;
    setLoaded(null);
    setPlayingNow(false);
    setFailed(false);
    setTimeNow(0);
    return flushed;
  };

  const open: Player["open"] = async (book, fileId, options) => {
    const seq = ++openSeqRef.current;
    const autoplay = options?.autoplay !== false;
    if (loadedRef.current?.fileId === fileId) {
      if (autoplay && !playingRef.current) play();
      return;
    }
    const fresh = { staleTime: 0 };
    const [detail, position, reading] = await Promise.all([
      queryClient.fetchQuery({ ...audiobookQuery(fileId), ...fresh }),
      queryClient.fetchQuery({ ...positionQuery(fileId), ...fresh }),
      queryClient.fetchQuery({ ...myReadingQuery(book.id), ...fresh }),
    ]);
    if (openSeqRef.current !== seq) return;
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

    if (loadedRef.current) void flush();
    stopAudio();
    ownPlaceRef.current = {
      time: stored,
      reachedAt: position?.reachedAt ?? 0,
      sent: true,
      revision: position?.revision ?? 0,
    };
    const next = { book, fileId, line };
    localStorage.setItem(openKey, JSON.stringify({ book, fileId }));
    loadedRef.current = next;
    loggedRef.current = null;
    setSleepNow(null);
    untouchedRef.current = !autoplay;
    setLoaded(next);
    setFailed(false);
    setTimeNow(start);
    const { index, offset } = trackAt(line, start);
    goTo(index, offset, autoplay);
    setPlayingNow(autoplay);
  };

  const setRate = (next: number) => {
    rateRef.current = next;
    localStorage.setItem(rateKey, String(next));
    setRateState(next);
    applyRate();
    const current = loadedRef.current;
    if (current) {
      syncPositionState(
        mediaSessionOf(),
        current.line.duration,
        timeRef.current,
        next,
      );
    }
  };

  const setSleep = (choice: SleepChoice) => {
    const current = loadedRef.current;
    if (!current) return;
    setSleepNow(sleepFor(choice, Date.now(), current.line, timeRef.current));
  };

  /** Pauses when the timer has run out; whether it did. */
  const sleepIfDue = (time: number) => {
    if (!sleepDue(sleepRef.current, Date.now(), time)) return false;
    setSleepNow(null);
    pause();
    return true;
  };

  const jumpToChapter = (index: number) => {
    const chapter = loadedRef.current?.line.chapters[index];
    seek(chapter?.start ?? 0);
  };

  const onTimeUpdate = () => {
    const audio = audioRef.current;
    const current = loadedRef.current;
    // Not playing, the time we set is the truth: the element may clamp it.
    if (!audio || !current || audio.paused || pendingRef.current !== null) {
      return;
    }
    const at = Math.round(
      timeOf(current.line, trackRef.current, audio.currentTime * 1000),
    );
    setTimeNow(at);
    sleepIfDue(at);
  };

  const onLoadedMetadata = () => {
    const audio = audioRef.current;
    if (!audio) return;
    applyRate();
    if (pendingRef.current !== null) {
      audio.currentTime = pendingRef.current / 1000;
      pendingRef.current = null;
    }
  };

  const onEnded = () => {
    const current = loadedRef.current;
    if (!current) return;
    if (trackRef.current < current.line.tracks.length - 1) {
      const next = trackRef.current + 1;
      const at = timeOf(current.line, next, 0);
      setTimeNow(at);
      if (sleepIfDue(at)) {
        goTo(next, 0, false);
        return;
      }
      goTo(next, 0, true);
      return;
    }
    setSleepNow(null);
    setTimeNow(current.line.duration);
    setPlayingNow(false);
  };

  const onError = () => {
    if (!loadedRef.current) return;
    // The element keeps the error: the next play or seek loads the track again.
    // Paused, so that a late time update is not counted without a track.
    audioRef.current?.pause();
    trackRef.current = -1;
    setFailed(true);
    setPlayingNow(false);
  };

  const latest = useRef({
    open,
    close,
    play,
    pause,
    seek,
    jumpToChapter,
    setRate,
    setSleep,
    sleepIfDue,
    flush,
    savePlace: () => savePlace(timeRef.current),
    logProgress: () => logProgress(timeRef.current),
  });
  latest.current = {
    open,
    close,
    play,
    pause,
    seek,
    jumpToChapter,
    setRate,
    setSleep,
    sleepIfDue,
    flush,
    savePlace: () => savePlace(timeRef.current),
    logProgress: () => logProgress(timeRef.current),
  };

  // Bring back what was open before a reload, paused: playing needs a gesture.
  useEffect(() => {
    const stored = parseOpenPlayer(localStorage.getItem(openKey), "coverUrl");
    if (!stored) {
      localStorage.removeItem(openKey);
      return;
    }
    const forget = () => {
      const now = parseOpenPlayer(localStorage.getItem(openKey), "coverUrl");
      if (!loadedRef.current && now?.fileId === stored.fileId) {
        localStorage.removeItem(openKey);
      }
    };
    const seq = openSeqRef.current;
    void queryClient
      .fetchQuery(bookQuery(stored.book.id))
      .then((detail) => {
        if (openSeqRef.current !== seq) return;
        if (!hasPlayableAudioFile(detail.files, stored.fileId)) {
          forget();
          return;
        }
        return latest.current.open(stored.book, stored.fileId, {
          autoplay: false,
        });
      })
      .catch(forget);
  }, [queryClient]);

  // Whatever the element does itself, such as a media key pausing it.
  const onPlay = () => {
    if (!loadedRef.current) return;
    untouchedRef.current = false;
    setPlayingNow(true);
  };
  const onPause = () => {
    const audio = audioRef.current;
    if (
      audio &&
      !audio.ended &&
      pendingRef.current === null &&
      // The event of the pause before this play.
      askingRef.current === null
    ) {
      setPlayingNow(false);
    }
  };

  // A timer in minutes pauses when its moment comes, even if no audio arrives.
  const sleepUntil = sleep?.kind === "time" ? sleep.until : null;
  useEffect(() => {
    if (sleepUntil === null) return;
    const timer = setTimeout(
      () => latest.current.sleepIfDue(timeRef.current),
      Math.max(0, sleepUntil - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [sleepUntil]);

  const wasPlaying = useRef(false);
  useEffect(() => {
    if (wasPlaying.current && !isPlaying) void latest.current.flush();
    wasPlaying.current = isPlaying;
  }, [isPlaying]);

  const isOpen = loaded !== null;
  useEffect(() => {
    if (!isOpen || !isPlaying) return;
    const place = setInterval(
      () => void latest.current.savePlace(),
      placeEveryMs,
    );
    const progress = setInterval(
      () => void latest.current.logProgress(),
      progressEveryMs,
    );
    return () => {
      clearInterval(place);
      clearInterval(progress);
    };
  }, [isOpen, isPlaying]);

  useEffect(() => {
    if (!isOpen) return;
    const leave = () => void latest.current.flush();
    const hide = () => document.visibilityState === "hidden" && leave();
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", leave);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", leave);
    };
  }, [isOpen]);

  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      if (loadedRef.current) void latest.current.flush();
      if (!audio) return;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    };
  }, []);

  const chapterTitle =
    loaded && chapterIndex !== undefined
      ? (loaded.line.chapters[chapterIndex]?.title ?? "")
      : undefined;
  useMediaSession(
    loaded,
    chapterTitle,
    chapterIndex,
    isPlaying,
    rate,
    latest,
    timeRef,
  );

  const value = useMemo<Player>(
    () => ({
      playing: loaded
        ? { bookId: loaded.book.id, fileId: loaded.fileId }
        : null,
      book: loaded?.book ?? null,
      line: loaded?.line ?? null,
      isPlaying,
      rate,
      failed,
      sleep,
      open: (book, fileId, options) =>
        latest.current.open(book, fileId, options),
      close: (options) => latest.current.close(options),
      flush: () => latest.current.flush(),
      toggle: () =>
        playingRef.current ? latest.current.pause() : latest.current.play(),
      seek: (target, options) => latest.current.seek(target, options),
      save: () => void latest.current.savePlace(),
      skip: (ms) => latest.current.seek(timeRef.current + ms),
      jumpToChapter: (index) => latest.current.jumpToChapter(index),
      setRate: (next) => latest.current.setRate(next),
      setSleep: (choice) => latest.current.setSleep(choice),
    }),
    [loaded, isPlaying, rate, failed, sleep],
  );

  return (
    <PlayerContext.Provider value={value}>
      <PlayerTimeContext.Provider value={timeStore}>
        {children}
        {/* biome-ignore lint/a11y/useMediaCaption: spoken audiobooks have no captions */}
        <audio
          ref={audioRef}
          preload="auto"
          onTimeUpdate={onTimeUpdate}
          onLoadedMetadata={onLoadedMetadata}
          onEnded={onEnded}
          onError={onError}
          onPlay={onPlay}
          onPause={onPause}
        />
      </PlayerTimeContext.Provider>
    </PlayerContext.Provider>
  );
}

/** The media keys and the system's now-playing display. */
function useMediaSession(
  loaded: Loaded | null,
  chapterTitle: string | undefined,
  chapterIndex: number | undefined,
  isPlaying: boolean,
  rate: number,
  latest: React.RefObject<{
    play(): void;
    pause(): void;
    seek(time: number): void;
    jumpToChapter(index: number): void;
  }>,
  timeRef: React.RefObject<number>,
) {
  const book = loaded?.book;
  const chapters = loaded?.line.chapters;
  const duration = loaded?.line.duration;
  const bookId = book?.id;

  useEffect(() => {
    if (!bookId || !("mediaSession" in navigator)) return;
    const { mediaSession } = navigator;
    const move = (ms: number) => latest.current.seek(timeRef.current + ms);
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ["play", () => latest.current.play()],
      ["pause", () => latest.current.pause()],
      ["seekbackward", () => move(-backMs)],
      ["seekforward", () => move(forwardMs)],
      ["seekto", (details) => latest.current.seek(seekTimeToMs(details))],
    ];
    for (const [action, handler] of handlers) {
      mediaSession.setActionHandler(action, handler);
    }
    return () => {
      for (const [action] of handlers) {
        mediaSession.setActionHandler(action, null);
      }
      mediaSession.metadata = null;
      try {
        mediaSession.setPositionState?.();
      } catch {}
    };
  }, [bookId, latest, timeRef]);

  useEffect(() => {
    if (!book || !chapters || !("mediaSession" in navigator)) return;
    const { mediaSession } = navigator;
    const step = (direction: -1 | 1) => () => {
      const here = chapterIndex ?? 0;
      const target =
        direction === 1
          ? here + 1
          : timeRef.current - (chapters[here]?.start ?? 0) > 3000
            ? here
            : here - 1;
      if (target >= 0 && target < chapters.length) {
        latest.current.jumpToChapter(target);
      }
    };
    mediaSession.setActionHandler("previoustrack", step(-1));
    mediaSession.setActionHandler("nexttrack", step(1));
    return () => {
      mediaSession.setActionHandler("previoustrack", null);
      mediaSession.setActionHandler("nexttrack", null);
    };
  }, [book, chapters, chapterIndex, latest, timeRef]);

  useEffect(() => {
    if (!book || !("mediaSession" in navigator)) return;
    const cover = book.coverUrl
      ? new URL(book.coverUrl, location.href).href
      : undefined;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: chapterTitle || book.title,
      artist: book.authors.join(", "),
      album: book.title,
      artwork: cover ? [{ src: cover }] : [],
    });
  }, [book, chapterTitle]);

  useEffect(() => {
    if (!bookId || !("mediaSession" in navigator)) return;
    navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";
    if (duration !== undefined) {
      syncPositionState(mediaSessionOf(), duration, timeRef.current, rate);
    }
  }, [bookId, duration, isPlaying, rate, timeRef]);
}
