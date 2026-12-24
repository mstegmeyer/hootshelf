import {
  markLeadMs,
  newerPlaceWaitMs,
  opensAt,
  type SleepChoice,
  type SleepTimer,
  sleepAfterMove,
  sleepDue,
  sleepFor,
  timeOf,
  trackAt,
} from "@hootshelf/core";
import { useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { getAudiobook } from "../../data/audiobooks.ts";
import { getBook } from "../../data/library.ts";
import {
  forgetOpenPlayer,
  openPlayerToRestore,
  rememberOpenPlayer,
  stillPlayable,
} from "../../data/open-player.ts";
import {
  placeOf,
  playerActionOnSession,
  timeOfPlace,
} from "../../data/player-rules.ts";
import {
  playerSettings,
  savePlayerSettings,
} from "../../data/player-settings.ts";
import { positionToOpen } from "../../data/positions.ts";
import { getMyReading } from "../../data/reading.ts";
import { subscribe } from "../../data/version.ts";
import { localDb } from "../../local-db.ts";
import { thumbnailFile } from "../books/thumbnails.ts";
import { holdFile, trackUri } from "../downloads/files.ts";
import { syncQuickActions } from "../quick-actions/quick-actions.ts";
import { sendLogged, sendPositions } from "../reading/tracking.ts";
import {
  getSession,
  onSessionChange,
  onSessionReset,
} from "../session/session.ts";
import { syncWidget } from "../widget/widget.ts";
import { after } from "./after.ts";
import {
  createEngine,
  type Engine,
  type EngineStatus,
} from "./player-engine.ts";
import { logProgress, savePlace } from "./tracking.ts";

type Line = NonNullable<ReturnType<typeof getAudiobook>>;

export type PlayerSession = {
  bookId: string;
  fileId: string;
  title: string;
  authors: string[];
  thumbnailUrl: string | null;
  coverUri: string | null;
  line: Line;
  /** Milliseconds on the book's line. */
  time: number;
  playing: boolean;
  rate: number;
  sleep: SleepTimer;
  atEnd: boolean;
  /** A track file is missing from the device. */
  failed: boolean;
  /** Where "Back to where you were" leads after a jump to a bookmark, until the next move. */
  backTo: number | null;
};

const saveEvery = 10_000;
const logEvery = 60_000;
/** After a seek, the engine may still report the place from before it for this long. */
const seekSettleMs = 1000;

let session: PlayerSession | null = null;
let engine: Engine | null = null;
let trackIndex = 0;
let generation = 0;
let lastSaved = 0;
let lastLogged = 0;
let lastSeek = 0;
let stopWatching: (() => void) | null = null;
let opening: string | null = null;
let openingAutoplay = false;
/** Opened and not yet played or moved: nothing is saved or logged. */
let untouched = false;
/** The stored place this player stands for, opened at or saved last: any other one is a newer place from another device. */
let ownLocator: string | null = null;
/** A play asking the server for a newer place; `waiting` while the audio has not started. */
let asking: { since: number; waiting: boolean } | null = null;
const listeners = new Set<() => void>();

function publish(next: PlayerSession | null) {
  session = next;
  for (const listener of listeners) listener();
}

function update(change: Partial<PlayerSession>) {
  if (session) publish({ ...session, ...change });
}

export const playerIsOpen = () => session !== null;

export const getPlayerSession = () => session;

export function onPlayerSessionChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The open audiobook, for the mini player and the full player. */
export function usePlayerSession(): PlayerSession | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => session,
  );
}

/** Whether an answer still moves the play; until then its place must not replace a newer one. */
const isAsking = () =>
  asking !== null && Date.now() - asking.since <= newerPlaceWaitMs;

function stopAsking() {
  if (isAsking()) untouched = true;
  asking = null;
}

/** Saves the place unless it has not moved: a paused player must not outdate one saved on another device. */
function keepPlace(s: PlayerSession, time: number) {
  const { locator } = placeOf(time, s.line.duration);
  if (locator === ownLocator) return;
  ownLocator = locator;
  savePlace(s.line, time);
}

function flush(s: PlayerSession, time: number) {
  if (untouched || isAsking()) return;
  keepPlace(s, time);
  logProgress(s.line, time);
  lastSaved = lastLogged = Date.now();
  sendLogged();
  void sendPositions();
  syncQuickActions();
  syncWidget();
}

function loadTrack(time: number, play: boolean) {
  const s = session;
  if (!s || !engine) return;
  const { index, offset } = trackAt(s.line, time);
  const track = s.line.tracks[index];
  const uri = track ? trackUri(s.fileId, track) : null;
  if (!uri) {
    update({ time, playing: false, failed: true });
    return;
  }
  trackIndex = index;
  engine.load(uri, { offset, play });
  update({ time, playing: play, atEnd: false, failed: false });
}

function pauseNow() {
  const s = session;
  if (!s) return;
  stopAsking();
  engine?.pause();
  update({ playing: false });
  flush(s, s.time);
}

function onStatus(status: EngineStatus) {
  const s = session;
  if (!s) return;
  // The pause from before this play.
  if (asking?.waiting && !status.playing) return;
  // A status sent before a seek finished must not put the old place back.
  const time =
    Date.now() - lastSeek < seekSettleMs
      ? s.time
      : Math.round(timeOf(s.line, trackIndex, status.offset));
  const playing = status.playing || (status.buffering && s.playing);
  if (playerActionOnSession(getSession(), { playing }) === "pause") {
    pauseNow();
    return;
  }
  // After a pause the engine still reports a slightly later time, which is not a move.
  if (!playing && !s.playing) return;
  update({ time, playing });
  if (!s.playing) {
    // Played from outside: a headset's button, the lock screen, the end of a call.
    askForNewerPlace(false);
    playOn(true);
    return;
  }
  if (!playing) {
    // Paused from outside: the lock screen, a call, another app's sound.
    stopAsking();
    flush(s, time);
    return;
  }
  const now = Date.now();
  if (sleepDue(s.sleep, now, time)) {
    update({ sleep: null });
    pauseNow();
    return;
  }
  if (now - lastSaved >= saveEvery) {
    keepPlace(s, time);
    lastSaved = now;
  }
  if (now - lastLogged >= logEvery) {
    logProgress(s.line, time);
    lastLogged = now;
  }
}

function onFinished() {
  const s = session;
  if (!s) return;
  const next = trackIndex + 1;
  if (next >= s.line.tracks.length) {
    update({
      time: s.line.duration,
      playing: false,
      atEnd: true,
      sleep: null,
    });
    flush(s, s.line.duration);
    return;
  }
  const start = timeOf(s.line, next, 0);
  const due = sleepDue(s.sleep, Date.now(), start);
  if (due) update({ sleep: null });
  loadTrack(start, !due);
}

/**
 * Opens an audiobook and plays it from `from`, else from where the person
 * left off; replaces one that is open. `autoplay: false` opens it paused, as
 * when it comes back after the app was ended: then nothing is saved or logged
 * until it is played or moved, and the audio is not taken from other apps
 * until it is played.
 */
export async function openPlayer(file: {
  fileId: string;
  bookId: string;
  from?: number;
  autoplay?: boolean;
}) {
  const autoplay = file.autoplay !== false;
  if (session?.fileId === file.fileId) {
    if (autoplay && !session.playing) togglePlay();
    return;
  }
  if (opening === file.fileId) {
    if (autoplay) openingAutoplay = true;
    return;
  }
  closePlayer();
  const line = getAudiobook(localDb, file.fileId);
  const book = getBook(localDb, file.bookId);
  if (!line || !book) return;
  const own = ++generation;
  opening = file.fileId;
  openingAutoplay = autoplay;
  const userId = getSession().user?.id ?? "";
  const stored = positionToOpen(localDb, file.fileId);
  const start =
    file.from ??
    opensAt(
      line,
      timeOfPlace(stored),
      getMyReading(localDb, userId, file.bookId)?.current?.time ?? null,
    );
  const rate = playerSettings(localDb).rate;
  const coverUri = book.thumbnailUrl ? thumbnailFile(book.thumbnailUrl) : null;
  const mayPlay = () =>
    openingAutoplay &&
    playerActionOnSession(getSession(), { playing: true }) === "none";
  const opened = await createEngine(
    { onStatus, onFinished },
    {
      title: book.title,
      artist: book.authors.join(", "),
      ...(coverUri && { artworkUrl: coverUri }),
    },
    rate,
    mayPlay(),
  ).catch((error: unknown) => {
    if (generation === own) {
      opening = null;
      openingAutoplay = false;
    }
    throw error;
  });
  if (generation !== own) {
    opened.release();
    return;
  }
  const play = mayPlay();
  opening = null;
  openingAutoplay = false;
  engine = opened;
  // Where the person left off may have moved on another device: Play asks first.
  const atOnce = play && file.from !== undefined;
  untouched = !atOnce;
  ownLocator = stored?.locator ?? null;
  lastSaved = lastLogged = Date.now();
  publish({
    bookId: file.bookId,
    fileId: file.fileId,
    title: book.title,
    authors: book.authors,
    thumbnailUrl: book.thumbnailUrl,
    coverUri,
    line,
    time: start,
    playing: false,
    rate,
    sleep: null,
    atEnd: false,
    failed: false,
    backTo: null,
  });
  const appState = AppState.addEventListener("change", (state) => {
    if (state !== "background" || !session) return;
    if (asking?.waiting) {
      // The timer that ends the wait may not run from here on.
      asking.waiting = false;
      playOn();
    }
    flush(session, session.time);
  });
  const unsubscribe = subscribe(() => {
    if (session && !stillPlayable(localDb, session)) closePlayer();
  });
  // An update of the audiobook must not swap the files under the player.
  const release = holdFile(file.fileId);
  stopWatching = () => {
    appState.remove();
    unsubscribe();
    release();
  };
  rememberOpenPlayer(localDb, {
    book: {
      id: book.id,
      title: book.title,
      authors: book.authors,
      thumbnailUrl: book.thumbnailUrl,
    },
    fileId: file.fileId,
  });
  loadTrack(start, atOnce);
  if (play && !atOnce) playPlayer();
}

/**
 * Brings back, paused at the saved place, the audiobook that was open when
 * the app was last ended; forgets it when it can no longer be played here.
 */
export async function restorePlayer() {
  if (session || opening) return;
  const open = openPlayerToRestore(localDb);
  if (!open) return;
  try {
    await openPlayer({
      fileId: open.fileId,
      bookId: open.book.id,
      autoplay: false,
    });
  } catch {
    // The audiobook could not be loaded: show no mini player.
    if (!session) forgetOpenPlayer(localDb);
  }
}

/** Stops the audiobook, keeps the place and removes the mini player. */
export function closePlayer() {
  stopPlayer(true);
  forgetOpenPlayer(localDb);
  syncQuickActions();
  syncWidget();
}

function stopPlayer(keepPlace: boolean) {
  const s = session;
  opening = null;
  openingAutoplay = false;
  generation++;
  stopAsking();
  if (!s) return;
  if (keepPlace) flush(s, s.time);
  untouched = false;
  stopWatching?.();
  stopWatching = null;
  engine?.release();
  engine = null;
  publish(null);
}

/**
 * Plays on, from a newer place when the person listened on elsewhere since:
 * asks the server first, but waits only shortly for its answer.
 */
export function playPlayer() {
  if (!session || !engine || session.playing) return;
  // Android runs no timers while the app is not in front, so nothing would end
  // the wait: play at once there, and still move on an answer in time.
  const waiting =
    process.env.EXPO_OS !== "android" || AppState.currentState === "active";
  update({ playing: true });
  askForNewerPlace(waiting);
  if (!waiting) playOn();
}

function askForNewerPlace(waiting: boolean) {
  const own = { since: Date.now(), waiting };
  const end = () => {
    if (asking !== own) return;
    const inTime = isAsking();
    asking = null;
    if (own.waiting) playOn();
    else if (inTime) playOn(true);
  };
  asking = own;
  // The next timed save would put the old place over a newer one.
  lastSaved = lastLogged = own.since;
  if (waiting) after(newerPlaceWaitMs, end);
  void sendPositions().then(end);
}

/** `running`: the audio plays already, so only a newer place changes something. */
function playOn(running = false) {
  const s = session;
  if (!s || !engine) return;
  untouched = false;
  // A timer that ran out while paused would stop this play at once.
  const sleep = sleepDue(s.sleep, Date.now(), s.time) ? null : s.sleep;
  const stored = positionToOpen(localDb, s.fileId);
  if (stored && stored.locator !== ownLocator) {
    ownLocator = stored.locator;
    const time = opensAt(s.line, timeOfPlace(stored), null);
    update({ sleep: sleepAfterMove(sleep, s.line, time) });
    loadTrack(time, true);
    return;
  }
  update({ sleep });
  if (running) return;
  if (s.atEnd || s.failed) loadTrack(s.atEnd ? 0 : s.time, true);
  else engine.play();
}

export function pausePlayer() {
  if (session?.playing) pauseNow();
}

export function togglePlay() {
  const s = session;
  if (!s || !engine) return;
  if (s.playing) pauseNow();
  else playPlayer();
}

export function seekTo(time: number) {
  const s = session;
  if (!s || !engine) return;
  const starts = asking?.waiting ?? false;
  asking = null;
  untouched = false;
  const target = Math.min(Math.max(time, 0), s.line.duration);
  if (trackAt(s.line, target).index === trackIndex && !s.failed) {
    engine.seek(trackAt(s.line, target).offset);
    if (starts) engine.play();
    update({ time: target, atEnd: false });
  } else {
    loadTrack(target, s.playing);
  }
  update({ sleep: sleepAfterMove(s.sleep, s.line, target), backTo: null });
  lastSeek = Date.now();
  // Moved on purpose: log it now, since closing the player sheet or pausing may
  // never come, and the next timed log may be a minute away or never (paused).
  flush(s, target);
}

/** Plays a bookmarked moment from a little before it, keeping the way back. */
export function jumpToMark(at: number) {
  if (!session) return;
  const from = session.backTo ?? session.time;
  seekTo(at - markLeadMs);
  update({ backTo: from });
}

export function skip(by: number) {
  if (session) seekTo(session.time + by);
}

export function setRate(rate: number) {
  engine?.setRate(rate);
  update({ rate });
  savePlayerSettings(localDb, { rate });
}

export function setSleep(choice: SleepChoice) {
  const s = session;
  if (s) update({ sleep: sleepFor(choice, Date.now(), s.line, s.time) });
}

// No audio plays while the connect screen is shown; the player and its place
// stay so signing in again as the same person can go on listening.
onSessionChange(() => {
  if (playerActionOnSession(getSession(), session) === "pause") pauseNow();
});

// The phone's copy is about to be emptied, maybe for someone else: the place
// and the progress belong to the person leaving and stay out of it.
onSessionReset(() => {
  stopPlayer(false);
});
