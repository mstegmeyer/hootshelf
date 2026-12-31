import { actionTimes, createHeldStore } from "@hootshelf/core";
import {
  MutationObserver,
  notifyManager,
  type QueryClient,
} from "@tanstack/react-query";
import { createContext, useContext, useSyncExternalStore } from "react";
import { type ToastOptions, useToast } from "../components/ui/toast";
import { browserClock } from "./browser-clock";
import { useErrorMessage } from "./use-error-message";

export type HeldKind =
  | "loan"
  | "contact"
  | "copy"
  | "book"
  | "file"
  | "status"
  | "entry"
  | "genre"
  | "series"
  | "transcript"
  | "wishlistLink";

export type HeldKey = `${HeldKind}:${string}`;

export type HoldOptions = {
  /** The things that go, all of which an undo brings back. */
  keys: HeldKey[];
  /**
   * Sends the deletion with `init`, which lets the request outlive the page:
   * that can be left at any moment.
   */
  send(init: RequestInit): Promise<unknown>;
  /** Fetches the lists again; until then the things stay away. */
  refresh(): Promise<unknown>;
  /** Said at the bottom with "Undo", for things whose place is gone. */
  message?: string;
};

type Shown = {
  /** Returns how to close it. */
  toast(options: ToastOptions): () => void;
  errorMessage(error: Error): string;
};

/**
 * Until the pages were told about new data, which happens a moment after it is
 * there: a thing let go before that would come back for that moment.
 */
const pagesUpdated = () =>
  new Promise<void>((resolve) => notifyManager.schedule(resolve));

/** The app's deletions that wait, on top of the store that the phone shares. */
export function createHeldDeletions(queryClient: QueryClient) {
  const store = createHeldStore(browserClock);
  const endsAt = new Map<string, number>();
  // A mutation, so that an expired session leads to the sign-in page. Without
  // a connection it fails at once: signing out waits for it.
  const request = new MutationObserver(queryClient, {
    networkMode: "always",
    mutationFn: (send: () => Promise<unknown>) => send(),
  });

  return {
    ...store,
    hold({ keys, send, refresh, message }: HoldOptions, shown: Shown) {
      const end = performance.now() + actionTimes.held;
      for (const key of keys) if (!store.keys().has(key)) endsAt.set(key, end);
      let closeMessage: (() => void) | undefined;
      // An error passed on would count as a refusal of what just went well.
      const refreshed = () => refresh().catch(reportError);
      const isNew = store.hold({
        keys,
        send: async () => {
          closeMessage?.();
          await request.mutate(() => send({ keepalive: true }));
          await refreshed();
          await pagesUpdated();
        },
        failed: (error) => {
          shown.toast({ message: shown.errorMessage(error), tone: "error" });
          void refreshed();
        },
      });
      if (isNew && message) {
        closeMessage = shown.toast({
          message,
          undo: {
            ms: actionTimes.held,
            onClick: () => {
              for (const key of keys) store.undo(key);
            },
          },
        });
      }
    },
    /** How long a held thing can still be taken back. */
    msLeft: (key: HeldKey) => (endsAt.get(key) ?? 0) - performance.now(),
  };
}

export const HeldContext = createContext<ReturnType<
  typeof createHeldDeletions
> | null>(null);

export function useHeldDeletions() {
  const deletions = useContext(HeldContext);
  if (!deletions) throw new Error("useHeldDeletions needs a HeldProvider");
  return deletions;
}

/**
 * Deletions that can be undone for ten seconds before they are sent. What is
 * held has to leave its list at once: show it in a `HeldRow`, or leave out
 * what it `has`.
 */
export function useHeld() {
  const { subscribe, keys, undo, hold } = useHeldDeletions();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const held = useSyncExternalStore(subscribe, keys);
  return {
    has: (key: HeldKey) => held.has(key),
    undo: (key: HeldKey) => {
      undo(key);
    },
    hold: (options: HoldOptions) => hold(options, { toast, errorMessage }),
  };
}
