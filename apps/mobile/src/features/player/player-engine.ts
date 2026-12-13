import {
  type AudioPlayer,
  type AudioStatus,
  createAudioPlayer,
  setAudioModeAsync,
  setIsAudioActiveAsync,
} from "expo-audio";
import { skipBack, skipForward } from "../../data/player-rules.ts";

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
): Promise<Engine> {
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
  let loadedAt = 0;
  let sawUnloaded = false;
  let starting = false;
  let lockScreenSet = false;

  const playNow = () => {
    player.setPlaybackRate(rate);
    player.play();
  };

  const listener = player.addListener(
    "playbackStatusUpdate",
    (status: AudioStatus) => {
      if (pending) {
        if (!status.isLoaded) {
          sawUnloaded = true;
          return;
        }
        if (!sawUnloaded && Date.now() - loadedAt < settleMs) return;
        const { offset, play } = pending;
        pending = null;
        starting = play;
        const begin = () => {
          if (play && starting) playNow();
        };
        if (offset > 0) void player.seekTo(offset / 1000).then(begin);
        else begin();
        return;
      }
      if (status.didJustFinish) {
        handlers.onFinished();
        return;
      }
      if (starting) {
        if (!status.playing) return;
        starting = false;
      }
      handlers.onStatus({
        playing: status.playing,
        buffering: status.isBuffering,
        offset: status.currentTime * 1000,
      });
    },
  );

  return {
    load(uri, start) {
      pending = start;
      loadedAt = Date.now();
      sawUnloaded = false;
      starting = false;
      player.replace({ uri });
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
      starting = false;
      if (pending) pending.play = false;
      else player.pause();
    },
    seek(offset) {
      if (pending) pending.offset = offset;
      else void player.seekTo(offset / 1000);
    },
    setRate(next) {
      rate = next;
      if (player.playing) player.setPlaybackRate(next);
    },
    offset: () => player.currentTime * 1000,
    release() {
      listener.remove();
      player.clearLockScreenControls();
      player.pause();
      player.remove();
      void setIsAudioActiveAsync(false);
    },
  };
}
