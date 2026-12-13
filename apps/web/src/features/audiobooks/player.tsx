import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { myReadingQuery } from "../reading/queries";
import { audiobookQuery, positionQuery } from "./queries";
import { chapterAt, opensAt, type Timeline, timeOf, trackAt } from "./timeline";

export const backMs = 15_000;
export const forwardMs = 30_000;
export const speeds = [0.75, 1, 1.25, 1.5, 1.75, 2];
const rateKey = "player.rate";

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
  seek(time: number): void;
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
      audio.currentTime = offset / 1000;
    } else {
      trackRef.current = index;
      pendingRef.current = offset;
      audio.src = track.url;
      applyRate();
    }
    if (play) playAudio();
  };

  const seek = (target: number) => {
    const current = loadedRef.current;
    if (!current) return;
    const place = Math.min(Math.max(target, 0), current.line.duration);
    const atEnd = place >= current.line.duration;
    setTime(place);
    const { index, offset } = trackAt(current.line, place);
    goTo(index, offset, playingRef.current && !atEnd);
    if (atEnd && playingRef.current) {
      audioRef.current?.pause();
      setPlayingNow(false);
    }
  };

  const play = () => {
    const current = loadedRef.current;
    if (!current) return;
    setFailed(false);
    if (time >= current.line.duration) {
      setTime(0);
      goTo(0, 0, true);
    } else if (trackRef.current < 0) {
      const { index, offset } = trackAt(current.line, time);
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
    stopAudio();
    loadedRef.current = null;
    setLoaded(null);
    setPlayingNow(false);
    setFailed(false);
    setTime(0);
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

    stopAudio();
    const next = { book, fileId, line };
    loadedRef.current = next;
    setLoaded(next);
    setFailed(false);
    setTime(start);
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
    if (!audio || !current || pendingRef.current !== null) return;
    setTime(timeOf(current.line, trackRef.current, audio.currentTime * 1000));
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
      setTime(timeOf(current.line, next, 0));
      goTo(next, 0, true);
      return;
    }
    setTime(current.line.duration);
    setPlayingNow(false);
  };

  const onError = () => {
    if (!loadedRef.current) return;
    setFailed(true);
    setPlayingNow(false);
  };

  const latest = useRef({ play, pause, seek, jumpToChapter });
  latest.current = { play, pause, seek, jumpToChapter };
  const timeRef = useRef(time);
  timeRef.current = time;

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
