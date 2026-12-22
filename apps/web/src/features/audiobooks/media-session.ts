import { useEffect } from "react";
import {
  backMs,
  forwardMs,
  type PlayerController,
  type PlayerState,
} from "./player-controller";

/** Converts Media Session `seekto` details (in seconds) into player milliseconds. */
export function seekTimeToMs(
  details: Pick<MediaSessionActionDetails, "seekTime">,
) {
  const seconds = details.seekTime ?? 0;
  return Number.isFinite(seconds) ? Math.max(0, seconds * 1000) : 0;
}

/** Builds a valid MediaPositionState (in seconds), or null when values are invalid. */
export function positionStateOf(
  durationMs: number,
  positionMs: number,
  playbackRate: number,
): MediaPositionState | null {
  const duration = durationMs / 1000;
  const position = positionMs / 1000;
  if (
    !Number.isFinite(duration) ||
    duration <= 0 ||
    !Number.isFinite(position) ||
    !Number.isFinite(playbackRate) ||
    playbackRate <= 0
  ) {
    return null;
  }
  return {
    duration,
    playbackRate,
    position: Math.min(Math.max(position, 0), duration),
  };
}

/** Updates `navigator.mediaSession` position state when supported and values are valid. */
export function syncPositionState(
  mediaSession: Pick<MediaSession, "setPositionState"> | undefined,
  durationMs: number,
  positionMs: number,
  playbackRate: number,
) {
  if (typeof mediaSession?.setPositionState !== "function") return;
  const state = positionStateOf(durationMs, positionMs, playbackRate);
  if (!state) return;
  try {
    mediaSession.setPositionState(state);
  } catch {
    // Some browsers reject position updates during transient states.
  }
}

/** The media keys and the system's now-playing display. */
export function useMediaSession(
  player: PlayerController,
  { loaded, chapterIndex, isPlaying, rate }: PlayerState,
) {
  const book = loaded?.book;
  const chapters = loaded?.line.chapters;
  const duration = loaded?.line.duration;
  const bookId = book?.id;
  const chapterTitle =
    loaded && chapterIndex !== undefined
      ? (loaded.line.chapters[chapterIndex]?.title ?? "")
      : undefined;

  useEffect(() => {
    if (!bookId || !("mediaSession" in navigator)) return;
    const { mediaSession } = navigator;
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ["play", () => player.play()],
      ["pause", () => player.pause()],
      ["seekbackward", () => player.skip(-backMs)],
      ["seekforward", () => player.skip(forwardMs)],
      ["seekto", (details) => player.seek(seekTimeToMs(details))],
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
  }, [bookId, player]);

  useEffect(() => {
    if (!book || !chapters || !("mediaSession" in navigator)) return;
    const { mediaSession } = navigator;
    const step = (direction: -1 | 1) => () => {
      const here = chapterIndex ?? 0;
      const target =
        direction === 1
          ? here + 1
          : player.time.get() - (chapters[here]?.start ?? 0) > 3000
            ? here
            : here - 1;
      if (target >= 0 && target < chapters.length) {
        player.jumpToChapter(target);
      }
    };
    mediaSession.setActionHandler("previoustrack", step(-1));
    mediaSession.setActionHandler("nexttrack", step(1));
    return () => {
      mediaSession.setActionHandler("previoustrack", null);
      mediaSession.setActionHandler("nexttrack", null);
    };
  }, [book, chapters, chapterIndex, player]);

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
      syncPositionState(
        navigator.mediaSession,
        duration,
        player.time.get(),
        rate,
      );
    }
  }, [bookId, duration, isPlaying, rate, player]);
}
