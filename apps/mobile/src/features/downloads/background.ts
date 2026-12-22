import { type NativeModuleType, requireNativeModule } from "expo";

/** One file of a download, written whole to `destination` (a file URI) or not at all. */
export type Piece = { url: string; destination: string; size: number };

/** A download the native side still knows of, with what JavaScript gave it to find it again. */
export type BackgroundJob = { id: string; meta: string };

type Progress = { id: string; bytesWritten: number; totalBytes: number };

type BackgroundDownloadModule = NativeModuleType<{
  progress(event: Progress): void;
}> & {
  jobs(): BackgroundJob[];
  download(
    id: string,
    pieces: Piece[],
    options: {
      headers: Record<string, string>;
      cellular: boolean;
      title: string;
      channel: string;
      meta: string;
    },
  ): Promise<void>;
  setMeta(id: string, meta: string): void;
  cancel(id: string): void;
  cancelAll(): void;
};

// Looked up in each call, not at import, so that a build without the module
// starts.
const native = () =>
  requireNativeModule<BackgroundDownloadModule>("BackgroundDownload");

const progressListeners = new Map<string, (bytesWritten: number) => void>();
let subscription: { remove(): void } | null = null;

function listen(id: string, listener: (bytesWritten: number) => void) {
  progressListeners.set(id, listener);
  subscription ??= native().addListener("progress", (event) =>
    progressListeners.get(event.id)?.(event.bytesWritten),
  );
  return () => {
    if (progressListeners.get(id) !== listener) return;
    progressListeners.delete(id);
    if (progressListeners.size === 0) {
      subscription?.remove();
      subscription = null;
    }
  };
}

/**
 * Downloads the pieces under the system's care (a background URLSession on
 * iOS, WorkManager on Android), so that they go on while the app is in the
 * background. A second call with the same id while one runs joins it, and its
 * `meta` replaces the first one's.
 * Rejects with a message holding "status <code>" for an answer the server
 * refused. Aborting the signal cancels it; with no pieces it only forgets the
 * job.
 */
export async function downloadInBackground(
  id: string,
  pieces: Piece[],
  options: {
    headers: Record<string, string>;
    /** Whether mobile data may be used; otherwise it waits for Wi-Fi. */
    cellular: boolean;
    /** The notification's title on Android. */
    title: string;
    /** The notification channel's name on Android. */
    channel: string;
    /** Kept with the job and answered by `backgroundJobs`. */
    meta: string;
    signal: AbortSignal;
    /** Counts only the pieces of this call, not those complete before it. */
    onProgress: (bytesWritten: number) => void;
  },
): Promise<void> {
  if (pieces.length === 0) {
    native().cancel(id);
    return;
  }
  const { signal, onProgress, ...rest } = options;
  if (signal.aborted) throw new Error("cancelled");
  const unlisten = listen(id, onProgress);
  const cancel = () => native().cancel(id);
  signal.addEventListener("abort", cancel);
  try {
    await native().download(id, pieces, rest);
  } finally {
    signal.removeEventListener("abort", cancel);
    unlisten();
  }
}

/** The downloads started and not yet answered, such as those that ran on while the app was ended. */
export function backgroundJobs(): BackgroundJob[] {
  try {
    return native().jobs();
  } catch {
    return [];
  }
}

/** Replaces what is kept with a job; nothing happens when it is answered already. */
export function setBackgroundJobMeta(id: string, meta: string) {
  native().setMeta(id, meta);
}

export function cancelBackgroundJob(id: string) {
  try {
    native().cancel(id);
  } catch {
    // Without the module there is nothing to cancel.
  }
}

export function cancelAllBackgroundJobs() {
  try {
    native().cancelAll();
  } catch {
    // Without the module there is nothing to cancel.
  }
}
