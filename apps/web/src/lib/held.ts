import { actionTimes, createHeldStore } from "@hootshelf/core";
import {
  MutationObserver,
  notifyManager,
  type QueryClient,
} from "@tanstack/react-query";
import { createContext, useContext, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { type ToastOptions, useToast } from "../components/ui/toast";
import { browserClock } from "./browser-clock";
import { isNotFoundError } from "./query-client";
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
  /** What they are a part of: nothing is held that goes with it already. */
  within?: HeldKey;
  /**
   * Sends the deletion with `init`, which lets the request outlive the page:
   * that can be left at any moment. `leaving` when it is being left right now.
   */
  send(init: RequestInit, options: { leaving: boolean }): Promise<unknown>;
  /** Fetches the lists again; until then the things stay away. */
  refresh(): Promise<unknown>;
  /** Said at the bottom with "Undo", for things whose place is gone. */
  message?: string;
  /** Why it was refused, where `useErrorMessage` has no words of its own. */
  errorMessage?(error: Error): string;
} & (
  | {
      /** What a refusal calls them, such as "Dune" or "3 books". */
      name: string;
    }
  | {
      /** All that a refusal says, where "could not be deleted" does not fit. */
      refusal(reason: string): string;
    }
);

type Shown = {
  /** Returns how to close it. */
  toast(options: ToastOptions): () => void;
  errorMessage(error: Error): string;
  notDeleted(name: string, reason: string): string;
};

/** What somebody else has deleted meanwhile is gone, as was wished. */
export const ignoreGone = (error: Error) => {
  if (!isNotFoundError(error)) throw error;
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
  const messages = new Map<string, string | undefined>();
  // A mutation, so that an expired session leads to the sign-in page. Without
  // a connection it fails at once: signing out waits for it.
  const request = new MutationObserver(queryClient, {
    networkMode: "always",
    mutationFn: (send: () => Promise<unknown>) => send().catch(ignoreGone),
  });
  const underWay = new Set<Promise<unknown>>();

  return {
    ...store,
    /** Sends what is held, and waits for the answers but not for the lists. */
    async flush(options?: { leaving: boolean }) {
      void store.flush(options);
      await Promise.allSettled(underWay);
    },
    /** As `flush`, for the deletions that the thing is in. */
    async send(key: HeldKey) {
      void store.send(key);
      await Promise.allSettled(underWay);
    },
    hold(options: HoldOptions, shown: Shown) {
      const { keys, within, send, refresh, message, errorMessage } = options;
      const end = performance.now() + actionTimes.held;
      for (const key of keys) {
        if (store.keys().has(key)) continue;
        endsAt.set(key, end);
        messages.set(key, message);
      }
      let closeMessage: (() => void) | undefined;
      // An error passed on would count as a refusal of what just went well.
      const refreshed = () => refresh().catch(reportError);
      const isNew = store.hold({
        keys,
        within,
        send: async (options) => {
          closeMessage?.();
          const answer = request.mutate(() =>
            send({ keepalive: true }, options),
          );
          underWay.add(answer);
          await answer.finally(() => underWay.delete(answer));
          await refreshed();
          await pagesUpdated();
        },
        failed: (error) => {
          const reason = (errorMessage ?? shown.errorMessage)(error);
          shown.toast({
            message:
              "refusal" in options
                ? options.refusal(reason)
                : shown.notDeleted(options.name, reason),
            tone: "error",
          });
          void refreshed();
        },
      });
      if (isNew && message) {
        const isOver = () => !keys.some((key) => store.keys().has(key));
        const stop = store.subscribe(() => {
          if (!isOver()) return;
          stop();
          closeMessage?.();
        });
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
    /** What the message at the bottom says of a held thing, if it has one. */
    messageOf: (key: HeldKey) => messages.get(key) ?? "",
  };
}

type HeldDeletions = ReturnType<typeof createHeldDeletions> & {
  /** Tells a screen reader what has become of a row. */
  announce(text: string): void;
};

export const HeldContext = createContext<HeldDeletions | null>(null);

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
  const { t } = useTranslation("common");
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const held = useSyncExternalStore(subscribe, keys);
  return {
    has: (key: HeldKey) => held.has(key),
    undo: (key: HeldKey) => {
      undo(key);
    },
    hold: (options: HoldOptions) =>
      hold(options, {
        toast,
        errorMessage,
        notDeleted: (name, reason) => t("errors.notDeleted", { name, reason }),
      }),
  };
}
