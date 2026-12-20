import { chapterAt } from "@hootshelf/core";
import {
  buildCarPlaybackState,
  type CarLibraryStrings,
  type CarPlaybackState,
  nextChapterStart,
  nextPlaybackRate,
  previousChapterStart,
  queryCarLibrary,
} from "../../data/car-library.ts";
import { skipBack, skipForward } from "../../data/player-rules.ts";
import { nearestRate } from "../../data/player-settings.ts";
import { subscribe } from "../../data/version.ts";
import i18n from "../../i18n.ts";
import { localDb } from "../../local-db.ts";
import { thumbnailFile } from "../books/thumbnails.ts";
import {
  getPlayerSession,
  onPlayerSessionChange,
  openPlayer,
  pausePlayer,
  playPlayer,
  restorePlayer,
  seekTo,
  setRate,
  skip,
  togglePlay,
} from "../player/player-session.ts";
import {
  getSession,
  isSignedIn,
  onSessionChange,
  onSessionReset,
} from "../session/session.ts";
import {
  type CarCommandEvent,
  type CarPlayBookEvent,
  hasCarAudioModule,
  pushCarLibrarySnapshot,
  pushCarPlaybackState,
  subscribeCarAudio,
} from "./car-module.ts";

let started = false;
let lastLibraryJson: string | null = null;
let lastPlayback: { state: CarPlaybackState; pushedAt: number } | null = null;
let lastPlaybackWasNull = true;

function carStrings(): CarLibraryStrings {
  const t = i18n.t.bind(i18n);
  return {
    appName: t("common:appName"),
    continueSection: t("audiobooks:car.continue"),
    listeningSection: t("audiobooks:car.listening"),
    downloadedSection: t("audiobooks:car.downloaded"),
    chapters: t("audiobooks:car.chapters"),
    chapterFallback: t("audiobooks:player.chapter", { number: "{{number}}" }),
    nowPlaying: t("audiobooks:car.nowPlaying"),
    emptySignedOut: t("audiobooks:car.emptySignedOut"),
    emptyNoDownloads: t("audiobooks:car.emptyNoDownloads"),
    speed: t("audiobooks:player.speed"),
    skipBack: t("audiobooks:player.back"),
    skipForward: t("audiobooks:player.forward"),
    previousChapter: t("audiobooks:car.previousChapter"),
    nextChapter: t("audiobooks:car.nextChapter"),
  };
}

const chapterLabel = (number: number) =>
  i18n.t("audiobooks:player.chapter", { number });

function buildSnapshot() {
  const session = getSession();
  const userId = isSignedIn(session) ? (session.user?.id ?? null) : null;
  const player = getPlayerSession();
  return queryCarLibrary(localDb, {
    userId,
    activeFileId: player?.fileId ?? null,
    activeTime: player?.time ?? null,
    resolveCover: (thumbnailUrl) =>
      thumbnailUrl ? thumbnailFile(thumbnailUrl) : null,
    chapterLabel,
    strings: carStrings(),
  });
}

function pushLibrary(force = false) {
  const json = JSON.stringify(buildSnapshot());
  if (!force && json === lastLibraryJson) return;
  lastLibraryJson = json;
  pushCarLibrarySnapshot(json);
}

function shouldPushPlayback(next: CarPlaybackState, now: number): boolean {
  if (!lastPlayback) return true;
  const prev = lastPlayback.state;
  if (
    prev.bookId !== next.bookId ||
    prev.fileId !== next.fileId ||
    prev.chapterIndex !== next.chapterIndex ||
    prev.chapterCount !== next.chapterCount ||
    prev.chapterTitle !== next.chapterTitle ||
    prev.playing !== next.playing ||
    prev.rate !== next.rate ||
    prev.coverPath !== next.coverPath ||
    prev.canPreviousChapter !== next.canPreviousChapter ||
    prev.canNextChapter !== next.canNextChapter
  ) {
    return true;
  }
  const dt = Math.max(0, now - lastPlayback.pushedAt);
  const expected = prev.playing
    ? prev.chapterElapsedMs + dt * prev.rate
    : prev.chapterElapsedMs;
  // Push when the user sought or clock drift exceeds 1.5 s.
  return Math.abs(expected - next.chapterElapsedMs) >= 1500;
}

function pushPlayback(force = false) {
  const player = getPlayerSession();
  if (!player) {
    if (force || !lastPlaybackWasNull) {
      lastPlayback = null;
      lastPlaybackWasNull = true;
      pushCarPlaybackState(null);
    }
    return;
  }
  const next = buildCarPlaybackState({
    bookId: player.bookId,
    fileId: player.fileId,
    bookTitle: player.title,
    authors: player.authors,
    coverPath: player.coverUri,
    line: player.line,
    time: player.time,
    playing: player.playing,
    rate: player.rate,
    chapterLabel,
  });
  const now = Date.now();
  if (!force && !shouldPushPlayback(next, now)) return;
  lastPlayback = { state: next, pushedAt: now };
  lastPlaybackWasNull = false;
  pushCarPlaybackState(JSON.stringify(next));
}

async function handlePlayBook(event: CarPlayBookEvent) {
  if (!isSignedIn(getSession())) return;
  const current = getPlayerSession();
  if (current?.fileId === event.fileId) {
    if (event.chapterStartMs !== undefined) {
      seekTo(event.chapterStartMs);
    }
    playPlayer();
    pushPlayback(true);
    pushLibrary(true);
    return;
  }
  try {
    await openPlayer({
      bookId: event.bookId,
      fileId: event.fileId,
      from: event.chapterStartMs,
      autoplay: true,
    });
  } catch {
    // System refused audio activation (e.g. active phone call).
  }
  pushPlayback(true);
  pushLibrary(true);
}

async function playOrResumeContinue() {
  if (!isSignedIn(getSession())) return;
  if (getPlayerSession()) {
    playPlayer();
    return;
  }
  await restorePlayer();
  if (getPlayerSession()) {
    playPlayer();
    return;
  }
  const { continueItem } = buildSnapshot();
  if (continueItem) {
    await handlePlayBook({
      bookId: continueItem.bookId,
      fileId: continueItem.fileId,
    });
  }
}

function handleCommand(event: CarCommandEvent) {
  const player = getPlayerSession();
  switch (event.type) {
    case "play":
      void playOrResumeContinue();
      return;
    case "pause":
      pausePlayer();
      return;
    case "togglePlayPause":
      if (player) togglePlay();
      else void playOrResumeContinue();
      return;
    case "skipBackward":
      if (player) skip(-skipBack);
      return;
    case "skipForward":
      if (player) skip(skipForward);
      return;
    case "previousChapter": {
      if (!player) return;
      const target = previousChapterStart(player.line, player.time);
      if (target !== null) seekTo(target);
      return;
    }
    case "nextChapter": {
      if (!player) return;
      const target = nextChapterStart(player.line, player.time);
      if (target !== null) seekTo(target);
      return;
    }
    case "seek": {
      if (!player || event.positionMs === undefined) return;
      const base =
        player.line.chapters.length > 0
          ? chapterAt(player.line, player.time).start
          : 0;
      seekTo(base + Math.max(0, event.positionMs));
      return;
    }
    case "setRate": {
      if (!player) return;
      const nextRate =
        event.rate !== undefined
          ? nearestRate(event.rate)
          : nextPlaybackRate(player.rate);
      setRate(nextRate);
      return;
    }
  }
}

/**
 * Starts the CarPlay / Android Auto bridge once per app launch. Safe to call
 * eagerly at module load so cold car launches (before any phone screen mounts)
 * immediately answer browse requests and playback commands.
 */
export function startCarBridge() {
  if (started || !hasCarAudioModule()) return;
  started = true;

  let lastBookKey: string | null = null;
  onPlayerSessionChange(() => {
    pushPlayback();
    const player = getPlayerSession();
    const key = player ? `${player.fileId}:${player.playing}` : null;
    if (key !== lastBookKey) {
      lastBookKey = key;
      pushLibrary();
    }
  });

  subscribe(() => {
    pushLibrary();
  });

  onSessionChange(() => {
    pushLibrary(true);
    pushPlayback(true);
  });

  onSessionReset(() => {
    pushPlayback(true);
    pushLibrary(true);
  });

  i18n.on("languageChanged", () => {
    pushLibrary(true);
    pushPlayback(true);
  });

  subscribeCarAudio({
    onConnected: () => {
      void restorePlayer().finally(() => {
        pushLibrary(true);
        pushPlayback(true);
      });
    },
    onPlayBook: (event) => {
      void handlePlayBook(event);
    },
    onCommand: handleCommand,
  });

  pushLibrary(true);
  pushPlayback(true);
  if (isSignedIn(getSession())) {
    void restorePlayer();
  }
}
