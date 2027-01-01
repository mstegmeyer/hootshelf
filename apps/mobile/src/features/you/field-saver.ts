import { actionTimes } from "@hootshelf/core";

export type FieldView = {
  phase: "idle" | "empty" | "saving" | "saved" | "failed";
  /** What the field shows in place of the stored text, until that is saved. */
  typed: string | null;
  /** Why it failed. */
  error: Error | null;
};

const atRest: FieldView = { phase: "idle", typed: null, error: null };

/**
 * A text field that saves itself. It lives longer than the page it stands on,
 * so that an answer after closing still counts, and a page opened meanwhile
 * goes on with it.
 */
export function createFieldSaver({
  stored,
  send,
  isFinal,
}: {
  stored(): string;
  send(text: string): Promise<unknown>;
  /** Whether sending the same text again cannot help. */
  isFinal(error: Error): boolean;
}) {
  let now = atRest;
  const listeners = new Set<() => void>();
  let tell: ((error: Error) => void) | null = null;
  let isOpen = false;
  /** How many fields showing this are in sight. */
  let looking = 0;
  /** The refusal already said at the bottom. */
  let told: Error | null = null;
  /** Sent once the answer to `sending` is there, so that the last text wins. */
  let wanted: string | null = null;
  let sending: string | null = null;
  let running: Promise<void> | null = null;
  /** After a request without an answer, `stored` may be out of date. */
  let isUnsure = false;
  let person = 0;
  let savedTimer: ReturnType<typeof setTimeout> | undefined;

  const show = (next: Partial<FieldView>) => {
    clearTimeout(savedTimer);
    now = { ...now, error: null, ...next };
    for (const listener of listeners) listener();
  };

  const isStillTyped = (text: string) =>
    now.typed === null || now.typed.trim() === text;

  const say = (error: Error) => {
    told = error;
    tell?.(error);
  };

  // What was typed since keeps its own state, such as that of an empty field.
  const saved = (text: string) => {
    if (!isStillTyped(text)) return;
    show({ phase: "saved", typed: null });
    savedTimer = setTimeout(() => show({ phase: "idle" }), actionTimes.done);
  };

  const failed = (text: string, error: Error) => {
    if (!isOpen) {
      say(error);
      return show(atRest);
    }
    if (!isStillTyped(text)) return;
    show({ phase: "failed", typed: now.typed ?? text, error });
    if (looking === 0) say(error);
  };

  const run = async () => {
    const sentFor = person;
    while (wanted !== null) {
      const text = wanted;
      wanted = null;
      sending = text;
      show({ phase: "saving" });
      try {
        await send(text);
        if (person !== sentFor) return;
        isUnsure = false;
        if (wanted === null) saved(text);
      } catch (error) {
        if (person !== sentFor) return;
        isUnsure = true;
        if (wanted === null) failed(text, error as Error);
      }
      sending = null;
    }
  };

  /** Saves what was typed; resolves once nothing is under way any more. */
  const save = (): Promise<void> => {
    const text = now.typed?.trim();
    if (text === undefined) return running ?? Promise.resolve();
    if (text === "") {
      wanted = null;
      show({ phase: "empty" });
    } else if (text === sending) {
      wanted = null;
    } else if (running) {
      wanted = text;
    } else if (now.phase === "failed" && now.error && isFinal(now.error)) {
      return Promise.resolve();
    } else if (text === stored() && !isUnsure) {
      show(atRest);
    } else {
      wanted = text;
      const own = run().finally(() => {
        if (running === own) running = null;
      });
      running = own;
    }
    return running ?? Promise.resolve();
  };

  return {
    view: () => now,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    type(text: string) {
      show({ phase: "idle", typed: text });
    },
    save,
    /**
     * Gives up what was typed for the stored text. What is already being sent
     * stays under way, so that its refusal is still heard.
     */
    discard() {
      wanted = null;
      show(atRest);
    },
    /** Whether the last text could not be sent. */
    isUnsent: () => now.phase === "failed",
    /** For a field while it is in sight; returns what ends that. */
    look() {
      looking++;
      return () => {
        looking--;
      };
    },
    /**
     * For the page with the field, which calls the returned function as it
     * closes. What is refused from then on goes to `refused`.
     */
    open(refused: (error: Error) => void) {
      isOpen = true;
      tell = refused;
      return () => {
        isOpen = false;
        void save();
        const { phase, error } = now;
        if (phase === "failed" && error && error !== told) say(error);
        if (running === null || phase === "empty") show(atRest);
      };
    },
    /** Someone else comes: nothing of this person's may be sent or shown. */
    reset() {
      person++;
      wanted = null;
      sending = null;
      running = null;
      isUnsure = false;
      show(atRest);
    },
  };
}
