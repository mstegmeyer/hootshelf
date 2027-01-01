import {
  addSleep,
  chapterAt,
  markLeadMs,
  newerPlaceWaitMs,
  opensAt,
  placeAfterPause,
  type SleepChoice,
  type SleepTimer,
  sleepAfterMove,
  sleepDue,
  sleepFor,
  timeOf,
  trackAt,
} from "@hootshelf/core";
import { useSyncExternalStore } from "react";
import { AppState, Vibration } from "react-native";
import { audiobookOf, getAudiobook } from "../../data/audiobooks.ts";
import { isDownloaded } from "../../data/downloads.ts";
import { getBook } from "../../data/library.ts";
import {
  forgetOpenPlayer,
  isChosenPlace,
  openPlayerToRestore,
  rememberChosenPlace,
  rememberOpenPlayer,
  stillPlayable,
} from "../../data/open-player.ts";
import {
  fadeVolume,
  placeOf,
  playerActionOnSession,
  sleepFadeMs,
  sleepLeft,
  timeOfPlace,
} from "../../data/player-rules.ts";
import { playerSettings } from "../../data/player-settings.ts";
import { positionToOpen } from "../../data/positions.ts";
import { getMyReading } from "../../data/reading.ts";
import {
  askForTrack,
  type TrackSource,
  trackSource,
} from "../../data/track-source.ts";
import { subscribe } from "../../data/version.ts";
import { localDb } from "../../local-db.ts";
import { thumbnailFile } from "../books/thumbnails.ts";
import {
  downloadAutomatically,
  downloadWhileListening,
} from "../downloads/downloads.ts";
import { holdFile, trackUri } from "../downloads/files.ts";
import { syncQuickActions } from "../quick-actions/quick-actions.ts";
import { sendLogged, sendPositions } from "../reading/tracking.ts";
import {
  getSession,
  onSessionChange,
  onSessionReset,
  sessionExpired,
} from "../session/session.ts";
import { syncWidget } from "../widget/widget.ts";
import { after } from "./after.ts";
import {
  createEngine,
  type Engine,
  type EngineStatus,
} from "./player-engine.ts";
import { onShake, stayAwake } from "./shaking.ts";
import { logProgress, savePlace, takeProgressBack } from "./tracking.ts";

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
  /** Also while it waits for the server: Pause ends the waiting. */
  playing: boolean;
  /** Asked to play, but nothing is heard until the server sends more of the track. */
  waiting: boolean;
  rate: number;
  sleep: SleepTimer;
  /** The milliseconds a timer by the clock was set to, which its ring runs down. */
  sleepSpan: number;
  atEnd: boolean;
  /** A track is broken, or neither the device nor the server has it. */
  failed: boolean;
  /** Where "Back to where you were" leads after a jump to a bookmark or a line, until the next move. */
  backTo: number | null;
  /** How often the person has moved to another place. */
  moves: number;
};

const saveEvery = 10_000;
const logEvery = 60_000;
/** After a seek, the engine may still report the place from before it for this long. */
const seekSettleMs = 1000;
/** A streamed track is looked at this often, and waits for the server once it has stood still for so long. */
const lookEvery = 3000;
/** While it waits, the looks get rarer, up to this. */
const lookAtLeastEvery = 15_000;
/** Without a sound for this long, the player pauses: it must not start to talk hours later. */
const waitAtMost = 10 * 60_000;
/** Closer reports of the engine tell the same place: loading a track again shifts it by a moment. */
const movedMs = 100;
/** A track the server has but that still does not play is broken after this many tries. */
const triesPerTrack = 3;
/** For so long after the sleep timer stopped the book, shaking plays on. */
const shakeWindowMs = 2 * 60_000;
const vibrationMs = 200;

let session: PlayerSession | null = null;
let engine: Engine | null = null;
let trackIndex = 0;
/** Where the track in the engine came from; `null` when there is none that could play on, so that Play loads it. */
let from: TrackSource["from"] | null = null;
/** Listening from the server fetches the audiobook too, once per opening; "again" after the network was in the way. */
let copyToFetch: "first" | "again" | null = null;
let generation = 0;
let lastSaved = 0;
let lastLogged = 0;
let lastSeek = 0;
let stopWatching: (() => void) | null = null;
let opening: string | null = null;
let openingAutoplay = false;
/** When the audio last went on, or was asked to. */
let movedAt = 0;
/** While it waits: when the audio stopped. */
let silentSince = 0;
let looks = 0;
let triedLoads = 0;
/** The look at the streamed track that comes next or is under way. */
let nextLook: object | null = null;
/** Nothing heard and not moved since it was opened or Play was pressed: nothing is saved or logged. */
let untouched = false;
/** The stored place this player stands for, opened at or saved last: any other one is a newer place from another device. */
let ownLocator: string | null = null;
/** A play asking the server for a newer place; `waiting` while the audio has not started. */
let asking: { since: number; waiting: boolean } | null = null;
/** When the audio stopped, or the place it is at was reached; `null` once that pause is over. */
let pausedAt: number | null = null;
/** The furthest place heard before going back after a pause: what is saved until it is passed. */
let heardTo: number | null = null;
/** Whether the last play after a pause went back. */
let wentBack = false;
/** What the sleep timer was last set to, for shaking to start it again. */
let sleepChoice: SleepChoice = "off";
/** When the sleep timer stopped the book, while shaking still plays on. */
let sleptAt: number | null = null;
let stopShaking: (() => void) | null = null;
/** How long the sound takes to fade out: less than ten seconds after a play within the timer's last ones. */
let fadesOver = 0;
const listeners = new Set<() => void>();

function publish(next: PlayerSession | null) {
  session = next;
  for (const listener of listeners) listener();
  followShaking();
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

/** The place to keep: going back after a pause must not move it backwards. */
const placeHeard = (time: number) => Math.max(time, heardTo ?? 0);

/** Saves the place unless it has not moved: a paused player must not outdate one saved on another device. */
function keepPlace(s: PlayerSession, time: number) {
  const place = placeHeard(time);
  const { locator } = placeOf(place, s.line.duration);
  if (locator === ownLocator) return;
  ownLocator = locator;
  savePlace(s.line, place);
}

function flush(s: PlayerSession, time: number) {
  if (untouched || isAsking()) return;
  keepPlace(s, time);
  logProgress(s.line, placeHeard(time));
  lastSaved = lastLogged = Date.now();
  sendLogged();
  void sendPositions();
  syncQuickActions();
  syncWidget();
}

/**
 * Loads the track at `time`. One from the server is loaded only for playing:
 * at once or, with `soon`, in a moment.
 */
function loadTrack(time: number, play: boolean, soon = play) {
  const s = session;
  if (!s || !engine) return;
  // Only a copy on the device is kept from changing while the player is open.
  const line =
    from === "device" ? s.line : (getAudiobook(localDb, s.fileId) ?? s.line);
  const { index, offset } = trackAt(line, time);
  const track = line.tracks[index];
  const source = track && sourceOf(s.fileId, track);
  trackIndex = index;
  if (!source || (source.from === "server" && !soon)) {
    from = null;
    update({
      line,
      time,
      playing: false,
      waiting: false,
      atEnd: false,
      failed: !track,
    });
    return;
  }
  from = source.from;
  engine.load(source, { offset, play });
  update({
    line,
    time,
    playing: play,
    waiting: play && s.waiting && from === "server",
    atEnd: false,
    failed: false,
  });
  if (play) lookLater();
  fetchCopy();
}

/** Fetches the streamed audiobook along; where the network does not allow that, the next track or Play tries again. */
function fetchCopy() {
  if (!session || from !== "server" || copyToFetch === null) return;
  const own = generation;
  const again = copyToFetch === "again";
  copyToFetch = null;
  const { fileId, bookId, size, sha256 } = session.line;
  void downloadWhileListening(
    { fileId, bookId, format: "audio", size, sha256 },
    again,
  ).then((done) => {
    if (!done && generation === own) copyToFetch = "again";
  });
}

const sourceOf = (fileId: string, track: Line["tracks"][number]) =>
  trackSource(localDb, getSession(), fileId, track, trackUri);

/** Whether the engine may go on with its track: one that streams is loaded again once the copy is on the device. */
function keepsTrack(s: PlayerSession) {
  const track = s.line.tracks[trackIndex];
  return (
    from === "device" ||
    (from === "server" && track && sourceOf(s.fileId, track)?.from === "server")
  );
}

/** Looks after a streamed track in a while: iOS reports no stall, and neither system goes on by itself after a lost connection. */
function lookLater() {
  movedAt = Date.now();
  if (from === "device") return;
  const look = {};
  nextLook = look;
  const wait = Math.min(lookEvery * 2 ** looks, lookAtLeastEvery);
  after(wait, () => {
    if (nextLook === look) void lookAfterStream(look);
  });
}

async function lookAfterStream(look: object) {
  const s = session;
  if (!s?.playing) return;
  const now = Date.now();
  if (sleepDue(s.sleep, now, s.time)) {
    endSleep();
    pauseNow();
    return;
  }
  if (asking?.waiting || (from !== null && now - movedAt < lookEvery)) {
    lookLater();
    return;
  }
  looks++;
  if (!s.waiting) {
    silentSince = movedAt;
    update({ waiting: true });
    flush(s, s.time);
  }
  if (now - silentSince >= waitAtMost) {
    pauseNow();
    return;
  }
  const { server, token } = getSession();
  const track = s.line.tracks[trackIndex];
  const source = track && sourceOf(s.fileId, track);
  if (server !== null && token !== null && source?.from === "server") {
    const answer = await askForTrack({ baseUrl: server, token }, source);
    if (nextLook !== look) return;
    if (answer === "unauthorized") {
      // Pauses, as whenever the session ends.
      if (getSession().token === token) sessionExpired();
      return;
    }
    if (answer === "unreachable") {
      lookLater();
      return;
    }
    const broken = from === null && triedLoads === triesPerTrack;
    if (answer === "refused" || broken) {
      giveUp();
      return;
    }
    if (from === null) {
      triedLoads++;
      looks = 0;
    }
    // The person may have listened on elsewhere during the wait.
    await sendPositions();
    if (nextLook !== look) return;
  }
  playOn();
}

function giveUp() {
  pauseNow();
  from = null;
  update({ failed: true });
}

function onFailed() {
  const copyBroken = from === "device";
  from = null;
  // One that streams is loaded again by the next look.
  if (copyBroken && session?.playing) giveUp();
}

function pauseBegins(s: PlayerSession) {
  // Nothing was heard since Play: the pause goes on, and a play that went back
  // does not go back once more.
  if (pausedAt !== null || (untouched && wentBack)) return;
  pausedAt = s.waiting ? silentSince : Date.now();
}

/** Where playing goes on from `place`, a little earlier after a pause. */
function afterPause(s: PlayerSession, place: number) {
  const reachedAt = pausedAt;
  pausedAt = null;
  if (
    reachedAt === null ||
    !playerSettings(localDb).rewind ||
    isChosenPlace(localDb, s.fileId, place)
  ) {
    return place;
  }
  const from = placeAfterPause({
    reachedAt,
    now: Date.now(),
    place,
    floor: chapterAt(s.line, place).start,
  });
  wentBack = from < place;
  if (wentBack) heardTo = placeHeard(place);
  return from;
}

/** Paused from outside during a wait for the server. */
function onSilentPause() {
  if (session?.playing && !asking?.waiting) pauseNow();
}

function pauseNow() {
  const s = session;
  if (!s) return;
  stopAsking();
  pauseBegins(s);
  nextLook = null;
  engine?.pause();
  update({ playing: false, waiting: false });
  flush(s, s.time);
}

function onStatus(status: EngineStatus) {
  const s = session;
  if (!s) return;
  if (from === null) {
    if (status.playing) playFromPlace();
    return;
  }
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
  if (!s.playing) {
    // Played from outside: a headset's button, the lock screen, the end of a
    // call. The audio may have run for a while, but the pause was at `s.time`.
    update({ playing });
    untouched = true;
    askForNewerPlace(false);
    playOn(true);
    return;
  }
  const heard = status.playing && Math.abs(time - s.time) >= movedMs;
  update({ time, playing, waiting: s.waiting && playing && !heard });
  if (heard) {
    movedAt = Date.now();
    looks = 0;
    triedLoads = 0;
    // The system brought the track back by itself.
    if (s.waiting) askForNewerPlace(false);
    untouched = false;
  }
  if (!playing) {
    // Paused from outside: the lock screen, a call, another app's sound.
    stopAsking();
    pauseBegins(s);
    flush(s, time);
    return;
  }
  const now = Date.now();
  if (sleepDue(s.sleep, now, time)) {
    endSleep();
    pauseNow();
    return;
  }
  fadeOut();
  if (now - lastSaved >= saveEvery) {
    keepPlace(s, time);
    lastSaved = now;
  }
  if (now - lastLogged >= logEvery) {
    logProgress(s.line, placeHeard(time));
    lastLogged = now;
  }
}

/** Played from outside, such as by a headset's button, without a track to go on with. */
function playFromPlace() {
  engine?.pause();
  playPlayer();
}

function onFinished() {
  const s = session;
  if (!s) return;
  // Android "finishes" at once when nothing is loaded.
  if (from === null) {
    playFromPlace();
    return;
  }
  untouched = false;
  const next = trackIndex + 1;
  if (next >= s.line.tracks.length) {
    update({
      time: s.line.duration,
      playing: false,
      waiting: false,
      atEnd: true,
      sleep: null,
    });
    flush(s, s.line.duration);
    return;
  }
  const start = timeOf(s.line, next, 0);
  const due = sleepDue(s.sleep, Date.now(), start);
  if (due) {
    endSleep();
    pauseBegins(s);
  }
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
  const storedTime = timeOfPlace(stored);
  const start =
    file.from ??
    opensAt(
      line,
      storedTime,
      getMyReading(localDb, userId, file.bookId)?.current?.time ?? null,
    );
  const { rate, ...settings } = playerSettings(localDb);
  const coverUri = book.thumbnailUrl ? thumbnailFile(book.thumbnailUrl) : null;
  const mayPlay = () =>
    openingAutoplay &&
    playerActionOnSession(getSession(), { playing: true }) === "none";
  const opened = await createEngine(
    { onStatus, onFinished, onFailed, onSilentPause },
    {
      title: book.title,
      artist: book.authors.join(", "),
      skipBack: settings.skipBack,
      skipForward: settings.skipForward,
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
  untouched = true;
  from = null;
  copyToFetch = "first";
  ownLocator = stored?.locator ?? null;
  heardTo = null;
  pausedAt = null;
  wentBack = false;
  if (file.from !== undefined) {
    rememberChosenPlace(localDb, file.fileId, file.from);
  } else if (stored && start === storedTime) pausedAt = stored.reachedAt;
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
    waiting: false,
    rate,
    sleep: null,
    sleepSpan: 0,
    atEnd: false,
    failed: false,
    backTo: null,
    moves: 0,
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
    if (!session) return;
    if (!stillPlayable(localDb, session)) closePlayer();
    else if (from === "device" && !isDownloaded(localDb, session.fileId)) {
      // The person removed the copy, so it is not fetched again for this listening.
      copyToFetch = null;
      from = null;
      if (session.playing) loadTrack(session.time, true);
    }
    const { rate } = playerSettings(localDb);
    if (session && session.rate !== rate) {
      engine?.setRate(rate);
      update({ rate });
    }
    followShaking();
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
  loadTrack(start, atOnce, play);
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
  const wasOpen = session !== null;
  stopPlayer(true);
  forgetOpenPlayer(localDb);
  syncQuickActions();
  syncWidget();
  // A replaced audiobook could not be fetched while it was open.
  const { user } = getSession();
  if (wasOpen && user) void downloadAutomatically(user.id);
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
  from = null;
  nextLook = null;
  sleptAt = null;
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
  untouched = true;
  looks = 0;
  triedLoads = 0;
  askForNewerPlace(waiting);
  if (!waiting) playOn();
}

function askForNewerPlace(waiting: boolean) {
  const own = { since: Date.now(), waiting };
  const resumes = untouched;
  const end = () => {
    if (asking !== own) return;
    const inTime = isAsking();
    asking = null;
    if (own.waiting) playOn();
    else if (inTime) playOn(true, resumes);
  };
  asking = own;
  // The next timed save would put the old place over a newer one.
  lastSaved = lastLogged = own.since;
  if (waiting) after(newerPlaceWaitMs, end);
  void sendPositions().then(end);
}

/**
 * `running`: the audio plays already, so only another place changes something.
 * `resumes`: this ends a pause, not a wait for the connection, after which
 * nothing goes back.
 */
function playOn(running = false, resumes = untouched) {
  const s = session;
  if (!s || !engine) return;
  sleptAt = null;
  fullVolume();
  // A timer that ran out while paused would stop this play at once.
  const sleep = sleepDue(s.sleep, Date.now(), s.time) ? null : s.sleep;
  const stored = positionToOpen(localDb, s.fileId);
  if (stored && stored.locator !== ownLocator) {
    ownLocator = stored.locator;
    heardTo = null;
    const storedTime = timeOfPlace(stored);
    const place = opensAt(s.line, storedTime, null);
    pausedAt = resumes && place === storedTime ? stored.reachedAt : null;
    const time = afterPause(s, place);
    update({ sleep: sleepAfterMove(sleep, s.line, time) });
    loadTrack(time, true);
    return;
  }
  update({ sleep });
  if (!running && s.atEnd) {
    heardTo = null;
    loadTrack(0, true);
    return;
  }
  const time = afterPause(s, s.time);
  const { index, offset } = trackAt(s.line, time);
  if ((!running && !keepsTrack(s)) || (time < s.time && index !== trackIndex)) {
    loadTrack(time, true);
    return;
  }
  if (time < s.time) {
    engine.seek(offset);
    lastSeek = Date.now();
    update({ time });
  }
  if (!running) engine.play();
  fetchCopy();
  lookLater();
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

/** Moves the player, and the progress with it. */
export function seekTo(time: number) {
  const s = session;
  // Started over from its end, the book has been heard all the same.
  if (s && engine && !s.atEnd) {
    takeProgressBack(s.line, placeHeard(s.time), time);
  }
  movePlayer(time);
}

/** Takes an audiobook to a place chosen outside of the player, open or not. */
export function moveAudiobook(bookId: string, time: number) {
  if (session?.bookId === bookId) {
    movePlayer(time);
    return;
  }
  const line = audiobookOf(localDb, bookId);
  if (!line) return;
  rememberChosenPlace(localDb, line.fileId, time);
  savePlace(line, time);
  void sendPositions();
}

function movePlayer(time: number) {
  const s = session;
  if (!s || !engine) return;
  const starts = asking?.waiting ?? false;
  asking = null;
  untouched = false;
  if (starts) sleptAt = null;
  // As in `playOn`, which this play does not come to any more.
  const isOver = starts && sleepDue(s.sleep, Date.now(), s.time);
  const target = Math.round(Math.min(Math.max(time, 0), s.line.duration));
  if (s.playing) pausedAt = null;
  // Going back by hand moves the saved place too.
  if (target < s.time) heardTo = null;
  rememberChosenPlace(localDb, s.fileId, target);
  if (trackAt(s.line, target).index === trackIndex && keepsTrack(s)) {
    engine.seek(trackAt(s.line, target).offset);
    if (starts) engine.play();
    update({ time: target, atEnd: false });
    if (s.playing) lookLater();
  } else {
    loadTrack(target, s.playing);
  }
  update({
    sleep: isOver ? null : sleepAfterMove(s.sleep, s.line, target),
    backTo: null,
    moves: s.moves + 1,
  });
  fadeOut();
  lastSeek = Date.now();
  // Moved on purpose: log it now, since closing the player sheet or pausing may
  // never come, and the next timed log may be a minute away or never (paused).
  flush(s, target);
}

/** Plays a bookmarked moment or a line from a little before it, keeping the way back. */
export function jumpToMark(at: number, leadMs = markLeadMs) {
  if (!session) return;
  const from = session.backTo ?? session.time;
  movePlayer(at - leadMs);
  update({ backTo: from });
}

function skip(seconds: number) {
  if (session) seekTo(session.time + seconds * 1000);
}

export const skipBack = () => skip(-playerSettings(localDb).skipBack);

export const skipForward = () => skip(playerSettings(localDb).skipForward);

export function setSleep(choice: SleepChoice) {
  sleptAt = null;
  startSleep(choice);
}

function startSleep(choice: SleepChoice) {
  const s = session;
  if (!s) return;
  sleepChoice = choice;
  update({
    sleep: sleepFor(choice, Date.now(), s.line, s.time),
    sleepSpan: typeof choice === "number" ? choice * 60_000 : 0,
  });
  fullVolume();
}

/** More time for a timer by the clock. Shaking still gives back the length that was chosen. */
export function addSleepMinutes(minutes: number) {
  const s = session;
  if (s?.sleep?.kind !== "time") return;
  update({
    sleep: addSleep(s.sleep, minutes, Date.now()),
    sleepSpan: s.sleepSpan + minutes * 60_000,
  });
  fullVolume();
}

/** The speed under the finger; `changePlayerSettings` keeps the one it rests on. */
export function previewRate(rate: number) {
  engine?.setRate(rate);
  update({ rate });
}

/** The sleep timer has run out: shaking still plays on for a while. */
function endSleep() {
  if (stopShaking) {
    const at = Date.now();
    sleptAt = at;
    stayAwake(shakeWindowMs);
    after(shakeWindowMs, () => {
      if (sleptAt !== at) return;
      sleptAt = null;
      followShaking();
    });
  }
  update({ sleep: null });
}

/** Turns the sound down over what is left of the sleep timer's last seconds. */
function fadeOut() {
  const s = session;
  if (!s) return;
  const left = sleepLeft(s.sleep, Date.now(), s.time, s.rate);
  fadesOver = Math.max(fadesOver, Math.min(left, sleepFadeMs));
  engine?.setVolume(fadeVolume(left, fadesOver));
}

/** The next fading starts from the full sound, also when less than its ten seconds are left. */
function fullVolume() {
  fadesOver = 0;
  engine?.setVolume(1);
}

/** Uses the sensor only while a timer of some minutes runs down with the book, and for a while after it. */
function followShaking() {
  const listens =
    session !== null &&
    (sleptAt !== null || (session.playing && session.sleep?.kind === "time")) &&
    playerSettings(localDb).shake;
  if (listens && !stopShaking) {
    stopShaking = onShake(restartSleep);
  } else if (!listens && stopShaking) {
    stopShaking();
    stopShaking = null;
  }
}

function restartSleep() {
  if (getSession().token === null) return;
  // Where iOS suspended the app, the wait that ends the listening comes late.
  if (sleptAt !== null && Date.now() - sleptAt > shakeWindowMs) return;
  startSleep(sleepChoice);
  playPlayer();
  Vibration.vibrate(vibrationMs);
}

// No audio plays while the connect screen is shown; the player and its place
// stay so signing in again as the same person can go on listening.
onSessionChange(() => {
  if (playerActionOnSession(getSession(), session) === "pause") pauseNow();
  // What streams was loaded with the token that is gone.
  if (from === "server" && getSession().token === null) from = null;
});

// The phone's copy is about to be emptied, maybe for someone else: the place
// and the progress belong to the person leaving and stay out of it.
onSessionReset(() => {
  stopPlayer(false);
});
