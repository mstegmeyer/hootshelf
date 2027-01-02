import { actionTimes, type Clock } from "./action.ts";

/** A deletion that waits before it is sent, of one thing or several at once. */
export type Held = {
  keys: readonly string[];
  /** What the things are a part of, whose undo brings them back as well. */
  within?: string;
  /** How long it waits, unless it is as long as usual. */
  waitMs?: number;
  /** `leaving` when the page is being left, which a request has to outlive. */
  send(options: { leaving: boolean }): Promise<unknown>;
  failed(error: Error): void;
};

type Entry = {
  held: Held;
  timer: unknown;
  isSent: boolean;
  answered: Promise<void> | null;
};

/**
 * Keeps deletions back for a while, so that they can be undone. A key is
 * listed until its deletion was sent and answered, so that the thing does not
 * show up again before the lists are refreshed.
 */
export function createHeldStore(clock: Clock) {
  const listeners = new Set<() => void>();
  const entries = new Set<Entry>();
  let keys: ReadonlySet<string> = new Set();
  let sending: ReadonlySet<string> = new Set();

  const keysOf = (some: Entry[]) =>
    new Set(some.flatMap((entry) => entry.held.keys));

  const entriesChanged = () => {
    keys = keysOf([...entries]);
    sendingChanged();
  };

  // Not `keys`, which stay the same: whoever only shows those need not look.
  const sendingChanged = () => {
    sending = keysOf([...entries].filter((entry) => entry.isSent));
    for (const listener of listeners) listener();
  };

  const remove = (...removed: Entry[]) => {
    for (const entry of removed) {
      clock.clear(entry.timer);
      entries.delete(entry);
    }
    entriesChanged();
  };

  const deliver = async (entry: Entry, leaving: boolean) => {
    try {
      await entry.held.send({ leaving });
    } catch (error) {
      // First, so that `failed` can hold the same thing again.
      remove(entry);
      entry.held.failed(error as Error);
      return;
    }
    remove(entry);
  };

  const sendOnce = (entry: Entry, leaving: boolean) => {
    if (!entry.isSent) {
      // Before `send` is called, which may undo or flush.
      entry.isSent = true;
      entry.answered = deliver(entry, leaving);
      sendingChanged();
    }
    return entry.answered;
  };

  // Settled, because a `failed` that throws must not end the wait early.
  const sendAll = async (some: Entry[], leaving: boolean) => {
    await Promise.allSettled(some.map((entry) => sendOnce(entry, leaving)));
  };

  return {
    /**
     * Does nothing, and returns false, when all of it is held already, as
     * after a double click, or goes with what it is a part of.
     */
    hold(held: Held) {
      if (held.keys.every((key) => keys.has(key))) return false;
      if (held.within !== undefined && keys.has(held.within)) return false;
      const entry: Entry = {
        held,
        timer: null,
        isSent: false,
        answered: null,
      };
      entry.timer = clock.set(
        () => sendOnce(entry, false),
        held.waitMs ?? actionTimes.held,
      );
      entries.add(entry);
      entriesChanged();
      return true;
    },
    /**
     * Takes back every deletion that the thing is in, and those of its parts.
     * Whether it is back: false once a deletion of it is being sent.
     */
    undo(key: string) {
      const unsent = [...entries].filter(
        ({ held, isSent }) =>
          !isSent && (held.keys.includes(key) || held.within === key),
      );
      if (unsent.length === 0) return false;
      remove(...unsent);
      return !keys.has(key);
    },
    /** Sends everything now, and waits for what is already being sent. */
    async flush({ leaving } = { leaving: false }) {
      await sendAll([...entries], leaving);
    },
    /** As `flush`, for the deletions that the thing is in. */
    async send(key: string) {
      const some = [...entries].filter(({ held }) => held.keys.includes(key));
      await sendAll(some, false);
    },
    keys: () => keys,
    /** Those whose deletion is being sent, which no undo brings back. */
    sending: () => sending,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
