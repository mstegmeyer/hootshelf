import { type NativeModuleType, requireNativeModule } from "expo";

export type CarPlayBookEvent = {
  bookId: string;
  fileId: string;
  chapterStartMs?: number;
};

export type CarCommandType =
  | "play"
  | "pause"
  | "togglePlayPause"
  | "skipForward"
  | "skipBackward"
  | "nextChapter"
  | "previousChapter"
  | "seek"
  | "setRate";

export type CarCommandEvent = {
  type: CarCommandType;
  positionMs?: number;
  rate?: number;
};

type CarAudioNativeModule = NativeModuleType<{
  connected(): void;
  playBook(event: CarPlayBookEvent): void;
  command(event: CarCommandEvent): void;
}> & {
  setLibrarySnapshot(json: string): void;
  setPlaybackState(json: string | null): void;
  /** Only on iOS. */
  wait?(ms: number): Promise<void>;
};

// Looked up on use so a build without the native module still starts.
function native(): CarAudioNativeModule | null {
  try {
    return requireNativeModule<CarAudioNativeModule>("CarAudio");
  } catch {
    return null;
  }
}

export function hasCarAudioModule(): boolean {
  return native() !== null;
}

export function pushCarLibrarySnapshot(json: string) {
  native()?.setLibrarySnapshot(json);
}

export function pushCarPlaybackState(json: string | null) {
  native()?.setPlaybackState(json);
}

/** Resolves after `ms` without React Native's timers; null where the module has no such wait. */
export function nativeWait(ms: number): Promise<void> | null {
  return native()?.wait?.(ms) ?? null;
}

export function subscribeCarAudio(handlers: {
  onConnected: () => void;
  onPlayBook: (event: CarPlayBookEvent) => void;
  onCommand: (event: CarCommandEvent) => void;
}): () => void {
  const mod = native();
  if (!mod) return () => {};
  const subs = [
    mod.addListener("connected", handlers.onConnected),
    mod.addListener("playBook", handlers.onPlayBook),
    mod.addListener("command", handlers.onCommand),
  ];
  return () => {
    for (const sub of subs) sub.remove();
  };
}
