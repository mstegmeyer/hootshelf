import { type MutationKey, useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { ApiError } from "../../lib/api";
import { cancelRememberedUpload, type Progress } from "./upload";

/** An error that belongs on screen; cancelling an upload is not an error. */
export function visibleUploadError(error: Error | null): Error | null {
  return error && error.name !== "AbortError" ? error : null;
}

/**
 * A server refusal (duplicate, unsupported, too large, …) means this upload
 * should not be resumed next time; a transient stop keeps it resumable.
 */
export function shouldCancelRemembered(error: unknown): boolean {
  return error instanceof ApiError;
}

export type ChunkedUploadOptions<TInput, TResult> = {
  /** For whoever has to know that it runs. */
  mutationKey?: MutationKey;
  fingerprint: (input: TInput) => string;
  upload: (
    input: TInput,
    options: { signal: AbortSignal; onProgress: (progress: Progress) => void },
  ) => Promise<string>;
  finish: (id: string, input: TInput) => Promise<TResult>;
  onSuccess?: (result: TResult, input: TInput) => void | Promise<void>;
};

/**
 * Runs a resumable chunked upload and its follow-up step, owning the abort
 * controller, remembered fingerprint, progress state, refusal cleanup and
 * cancel-on-unmount behaviour.
 */
export function useChunkedUpload<TInput, TResult>({
  mutationKey,
  fingerprint,
  upload,
  finish,
  onSuccess,
}: ChunkedUploadOptions<TInput, TResult>) {
  const abort = useRef<AbortController>(null);
  const printRef = useRef<string | undefined>(undefined);
  const [progress, setProgress] = useState<Progress>();
  const [continued, setContinued] = useState(false);

  const mutation = useMutation({
    mutationKey,
    mutationFn: async (input: TInput) => {
      setContinued(false);
      const controller = new AbortController();
      abort.current = controller;
      printRef.current = fingerprint(input);
      try {
        const id = await upload(input, {
          signal: controller.signal,
          onProgress: (found) => {
            setProgress(found);
            setContinued(found.resumed);
          },
        });
        setProgress(undefined);
        return await finish(id, input);
      } finally {
        abort.current = null;
        setProgress(undefined);
      }
    },
    onSuccess,
    onError: async (error) => {
      if (shouldCancelRemembered(error)) {
        await cancelRememberedUpload(printRef.current);
      }
    },
  });

  const cancel = () => {
    if (!abort.current) return;
    abort.current.abort();
    void cancelRememberedUpload(printRef.current);
  };

  // Closing the dialog, or leaving the tab, cancels an upload that runs.
  useEffect(
    () => () => {
      if (!abort.current) return;
      abort.current.abort();
      void cancelRememberedUpload(printRef.current);
    },
    [],
  );

  return {
    mutate: mutation.mutate,
    isPending: mutation.isPending,
    progress,
    continued,
    error: visibleUploadError(mutation.error),
    cancel,
  };
}
