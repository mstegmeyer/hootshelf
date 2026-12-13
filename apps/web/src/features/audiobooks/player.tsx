import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { myReadingQuery, refreshReading, todayIso } from "../reading/queries";
import { audiobookQuery, positionQuery } from "./queries";
import { chapterAt, opensAt, type Timeline, timeOf, trackAt } from "./timeline";
import { entryKey, placeBody } from "./tracking";

export const backMs = 15_000;
export const forwardMs = 30_000;
export const speeds = [0.75, 1, 1.25, 1.5, 1.75, 2];
const rateKey = "player.rate";
const placeEveryMs = 30_000;
const progressEveryMs = 60_000;

/** Sent with `keepalive` so that it still goes out when the page is closing. */
const send = (url: string, method: "PUT" | "POST", body: unknown) =>
  fetch(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    keepalive: true,
  });

export type PlayerBook = {
  id: string;
  title: string;
  authors: string[];
  coverUrl: string | null;
};

type Loaded = { book: PlayerBook; fileId: string; line: Timeline };

type Player = {
  /** What is open, `null` while there is no bar. */
  playing: { bookId: string; fileId: string } | null;
  book: PlayerBook | null;
  line: Timeline | null;
  /** The place on the book's line, in milliseconds: the truth for the interface. */
  time: number;
  isPlaying: boolean;
  rate: number;
  failed: boolean;
  open(
    book: PlayerBook,
    fileId: string,
    options?: { fromStart?: boolean },
  ): Promise<void>;
  close(): void;
  toggle(): void;
  /** Moves to a time; `save: false` while a scrubber is still being dragged. */
  seek(time: number, options?: { save?: boolean }): void;
  /** Saves the place now. */
  save(): void;
  skip(ms: number): void;
  jumpToChapter(index: number): void;
  setRate(rate: number): void;
};

const PlayerContext = createContext<Player | null>(null);

export function usePlayer() {
  const player = useContext(PlayerContext);
  if (!player) throw new Error("usePlayer needs a PlayerProvider");
  return player;
}

function storedRate() {
  const rate = Number(localStorage.getItem(rateKey));
  return speeds.includes(rate) ? rate : 1;
}

/** Owns the one audio element of the app and the state of what it plays. */
export function PlayerProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const audioRef = useRef<HTMLAudioElement>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [time, setTime] = useState(0);
  const [isPlaying, setPlaying] = useState(false);
  const [rate, setRateState] = useState(storedRate);
  const [failed, setFailed] = useState(false);

  const loadedRef = useRef<Loaded | null>(null);
  const trackRef = useRef(-1);
  /** The offset to jump to once the track just chosen has loaded. */
  const pendingRef = useRef<number | null>(null);
  const playingRef = useRef(false);
  const rateRef = useRef(rate);
  const timeRef = useRef(0);
  const loggedRef = useRef<number | null>(null);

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

  const savePlace = (at: number) => {
    const current = loadedRef.current;
    if (!current) return;
    const { fileId, line } = current;
    send(
      `/api/v1/reading/positions/${fileId}`,
      "PUT",
      placeBody(at, line.duration, Date.now()),
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((position) => {
        if (position) {
          queryClient.setQueryData(positionQuery(fileId).queryKey, position);
        }
      })
      .catch(() => {});
  };

  /** One entry a day, raised as the listening goes on; only while reading the book. */
  const logProgress = (at: number) => {
    const current = loadedRef.current;
    if (!current || at <= 0 || at === loggedRef.current) return;
    const { book } = current;
    const status = queryClient.getQueryData(myReadingQuery(book.id).queryKey)
      ?.current?.status;
    if (status !== "reading") return;
    const date = todayIso();
    const key = entryKey(book.id, date);
    const id = localStorage.getItem(key) ?? crypto.randomUUID();
    localStorage.setItem(key, id);
    loggedRef.current = at;
    send(`/api/v1/reading/books/${book.id}/progress`, "POST", {
      date,
      time: at,
      id,
      automatic: true,
    })
      // A refusal is expected, for example after the status changed.
      .catch(() => {})
      .finally(() => void refreshReading(queryClient));
  };

  const flush = (at = timeRef.current) => {
    savePlace(at);
    logProgress(at);
  };

  const seek: Player["seek"] = (target, options) => {
    const current = loadedRef.current;
    if (!current) return;
    const place = Math.round(
      Math.min(Math.max(target, 0), current.line.duration),
    );
    const atEnd = place >= current.line.duration;
    setTime(place);
    timeRef.current = place;
    const { index, offset } = trackAt(current.line, place);
    goTo(index, offset, playingRef.current && !atEnd);
    if (atEnd && playingRef.current) {
      audioRef.current?.pause();
      setPlayingNow(false);
    }
    if (options?.save !== false) savePlace(place);
  };

  const play = () => {
    const current = loadedRef.current;
    if (!current) return;
    setFailed(false);
    if (timeRef.current >= current.line.duration) {
      setTime(0);
      timeRef.current = 0;
      goTo(0, 0, true);
    } else if (trackRef.current < 0) {
      const { index, offset } = trackAt(current.line, timeRef.current);
      goTo(index, offset, true);
    } else {
      playAudio();
    }
    setPlayingNow(true);
  };

  const pause = () => {
    audioRef.current?.pause();
    setPlayingNow(false);
  };

  const stopAudio = () => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    trackRef.current = -1;
    pendingRef.current = null;
  };

  const close = () => {
    flush();
    stopAudio();
    loadedRef.current = null;
    setLoaded(null);
    setPlayingNow(false);
    setFailed(false);
    setTime(0);
    timeRef.current = 0;
  };

  const open: Player["open"] = async (book, fileId, options) => {
    if (loadedRef.current?.fileId === fileId) {
      if (!playingRef.current) play();
      return;
    }
    const fresh = { staleTime: 0 };
    const [detail, position, reading] = await Promise.all([
      queryClient.fetchQuery({ ...audiobookQuery(fileId), ...fresh }),
      queryClient.fetchQuery({ ...positionQuery(fileId), ...fresh }),
      queryClient.fetchQuery({ ...myReadingQuery(book.id), ...fresh }),
    ]);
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

    if (loadedRef.current) flush();
    stopAudio();
    const next = { book, fileId, line };
    loadedRef.current = next;
    loggedRef.current = null;
    setLoaded(next);
    setFailed(false);
    setTime(start);
    timeRef.current = start;
    const { index, offset } = trackAt(line, start);
    goTo(index, offset, true);
    setPlayingNow(true);
  };

  const setRate = (next: number) => {
    rateRef.current = next;
    localStorage.setItem(rateKey, String(next));
    setRateState(next);
    applyRate();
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
    timeRef.current = at;
    setTime(at);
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
      timeRef.current = at;
      setTime(at);
      goTo(next, 0, true);
      return;
    }
    setTime(current.line.duration);
    timeRef.current = current.line.duration;
    setPlayingNow(false);
  };

  const onError = () => {
    if (!loadedRef.current) return;
    setFailed(true);
    setPlayingNow(false);
  };

  const latest = useRef({
    play,
    pause,
    seek,
    jumpToChapter,
    flush,
    savePlace: () => savePlace(timeRef.current),
    logProgress: () => logProgress(timeRef.current),
  });
  latest.current = {
    play,
    pause,
    seek,
    jumpToChapter,
    flush,
    savePlace: () => savePlace(timeRef.current),
    logProgress: () => logProgress(timeRef.current),
  };

  // Whatever the element does itself, such as a media key pausing it.
  const onPlay = () => {
    if (loadedRef.current) setPlayingNow(true);
  };
  const onPause = () => {
    const audio = audioRef.current;
    if (audio && !audio.ended && pendingRef.current === null) {
      setPlayingNow(false);
    }
  };

  const wasPlaying = useRef(false);
  useEffect(() => {
    if (wasPlaying.current && !isPlaying) latest.current.flush();
    wasPlaying.current = isPlaying;
  }, [isPlaying]);

  const isOpen = loaded !== null;
  useEffect(() => {
    if (!isOpen || !isPlaying) return;
    const place = setInterval(() => latest.current.savePlace(), placeEveryMs);
    const progress = setInterval(
      () => latest.current.logProgress(),
      progressEveryMs,
    );
    return () => {
      clearInterval(place);
      clearInterval(progress);
    };
  }, [isOpen, isPlaying]);

  useEffect(() => {
    if (!isOpen) return;
    const leave = () => latest.current.flush();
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
      if (!audio) return;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    };
  }, []);

  const chapter = loaded ? chapterAt(loaded.line, time) : null;
  const chapterIndex = chapter?.index;
  useMediaSession(
    loaded,
    chapter?.title,
    chapterIndex,
    isPlaying,
    latest,
    timeRef,
  );

  const value: Player = {
    playing: loaded ? { bookId: loaded.book.id, fileId: loaded.fileId } : null,
    book: loaded?.book ?? null,
    line: loaded?.line ?? null,
    time,
    isPlaying,
    rate,
    failed,
    open,
    close,
    toggle: () => (playingRef.current ? pause() : play()),
    seek,
    save: () => savePlace(timeRef.current),
    skip: (ms) => seek(timeRef.current + ms),
    jumpToChapter,
    setRate,
  };

  return (
    <PlayerContext.Provider value={value}>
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
    </PlayerContext.Provider>
  );
}

/** The media keys and the system's now-playing display. */
function useMediaSession(
  loaded: Loaded | null,
  chapterTitle: string | undefined,
  chapterIndex: number | undefined,
  isPlaying: boolean,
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
      ["seekto", (details) => latest.current.seek(details.seekTime ?? 0)],
    ];
    for (const [action, handler] of handlers) {
      mediaSession.setActionHandler(action, handler);
    }
    return () => {
      for (const [action] of handlers) {
        mediaSession.setActionHandler(action, null);
      }
      mediaSession.metadata = null;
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
  }, [bookId, isPlaying]);
}
