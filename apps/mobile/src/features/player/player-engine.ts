import {
  type AudioPlayer,
  type AudioStatus,
  createAudioPlayer,
  setAudioModeAsync,
  setIsAudioActiveAsync,
} from "expo-audio";
import { skipBack, skipForward } from "../../data/player-rules.ts";
import { hasCarAudioModule } from "../car/car-module.ts";
import { after } from "./after.ts";

export type EngineStatus = {
  playing: boolean;
  buffering: boolean;
  /** Milliseconds into the loaded track. */
  offset: number;
};

export type LockScreen = {
  title: string;
  artist: string;
  artworkUrl?: string;
};

export type Engine = {
  /** Loads a track file; `offset` and `play` apply once it is loaded. */
  load(uri: string, start: { offset: number; play: boolean }): void;
  play(): void;
  pause(): void;
  seek(offset: number): void;
  setRate(rate: number): void;
  /** Where the loaded track is now, in milliseconds. */
  offset(): number;
  release(): void;
};

// A replaced source may still report the old one's status for a moment.
const settleMs = 400;
const startMs = 1500;

/**
 * The one player of the app, on `expo-audio` (the only file that imports it):
 * plays one track file at a time with the silent switch on, in the background,
 * and with lock-screen controls. A finished track is reported through
 * `onFinished`; the session loads the next one.
 */
export async function createEngine(
  handlers: {
    onStatus(status: EngineStatus): void;
    onFinished(): void;
  },
  lock: LockScreen,
  initialRate: number,
  /** `false` waits for the first play to take the audio, as when the player comes back paused after a restart. */
  activateNow = true,
): Promise<Engine> {
  // Closing the last player turned audio off, and a play is ignored until it is
  // on again. On iOS this also takes the audio from other apps.
  let active = activateNow;
  if (active) await setIsAudioActiveAsync(true);
  await setAudioModeAsync({
    playsInSilentMode: true,
    shouldPlayInBackground: true,
    interruptionMode: "doNotMix",
    allowsRecording: false,
    shouldRouteThroughEarpiece: false,
  });
  const player: AudioPlayer = createAudioPlayer(null, {
    updateInterval: 500,
    keepAudioSessionActive: true,
  });
  let rate = initialRate;
  let pending: { offset: number; play: boolean } | null = null;
  let generation = 0;
  let loadedAt = 0;
  let sawUnloaded = false;
  let settling = false;
  let startedAt = 0;
  let released = false;
  // When `modules/car-audio` is linked, it owns the unified Now Playing /
  // Media3 session for lock screen, CarPlay, and Android Auto.
  const useExpoLockScreen = !hasCarAudioModule();
  let lockScreenSet = !useExpoLockScreen;
  let stopSettleTimer: (() => void) | undefined;

  let startCheck: ReturnType<typeof setTimeout> | undefined;

  const playNow = () => {
    startedAt = Date.now();
    player.setPlaybackRate(rate);
    if (active) {
      player.play();
    } else {
      active = true;
      void setIsAudioActiveAsync(true)
        .catch(() => {})
        .then(() => {
          // Paused or closed while audio was turned on.
          if (!released && startedAt !== 0) player.play();
        });
    }
    // A play the system refuses sends no status, so the pause is reported here.
    clearTimeout(startCheck);
    startCheck = setTimeout(() => {
      if (released || pending || startedAt === 0 || player.playing) return;
      handlers.onStatus({
        playing: false,
        buffering: false,
        offset: player.currentTime * 1000,
      });
    }, startMs);
  };

  /**
   * Brings the loaded track to where `pending` says, following what was asked
   * while it loaded, and only then starts it and lets statuses through.
   */
  const settle = async (own: number) => {
    if (settling || !pending) return;
    settling = true;
    const live = () => !released && own === generation;
    let at = 0;
    while (live() && pending && pending.offset !== at) {
      at = pending.offset;
      await player.seekTo(at / 1000);
    }
    if (!live() || !pending) return;
    const { play } = pending;
    pending = null;
    settling = false;
    if (play) playNow();
  };

  const listener = player.addListener(
    "playbackStatusUpdate",
    (status: AudioStatus) => {
      if (pending) {
        if (!status.isLoaded) sawUnloaded = true;
        else if (sawUnloaded || Date.now() - loadedAt >= settleMs) {
          void settle(generation);
        }
        return;
      }
      if (status.didJustFinish) {
        handlers.onFinished();
        return;
      }
      // Asked to play, not playing yet: the pause in between is not a pause.
      if (!status.playing && Date.now() - startedAt < startMs) return;
      handlers.onStatus({
        playing: status.playing,
        buffering: status.isBuffering,
        offset: status.currentTime * 1000,
      });
    },
  );

  return {
    load(uri, start) {
      const own = ++generation;
      pending = start;
      loadedAt = Date.now();
      sawUnloaded = false;
      settling = false;
      startedAt = 0;
      // A playing player would start the new track by itself, from its start.
      player.pause();
      player.replace({ uri });
      // iOS reports a loaded track once, which may be within the wait above.
      stopSettleTimer?.();
      stopSettleTimer = after(settleMs + 50, () => {
        if (own === generation && player.isLoaded) void settle(own);
      });
      if (!lockScreenSet) {
        lockScreenSet = true;
        player.setActiveForLockScreen(true, lock, {
          showSeekBackward: true,
          showSeekForward: true,
          seekBackwardIntervalSeconds: skipBack / 1000,
          seekForwardIntervalSeconds: skipForward / 1000,
        });
      }
    },
    play() {
      if (pending) pending.play = true;
      else playNow();
    },
    pause() {
      startedAt = 0;
      if (pending) pending.play = false;
      else player.pause();
    },
    seek(offset) {
      if (pending) pending.offset = offset;
      else void player.seekTo(offset / 1000);
    },
    setRate(next) {
      rate = next;
      player.setPlaybackRate(next);
    },
    offset: () => player.currentTime * 1000,
    release() {
      released = true;
      stopSettleTimer?.();
      clearTimeout(startCheck);
      listener.remove();
      if (useExpoLockScreen) player.clearLockScreenControls();
      player.pause();
      player.remove();
      void setIsAudioActiveAsync(false);
    },
  };
}
