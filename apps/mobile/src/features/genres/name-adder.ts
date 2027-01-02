export type AdderView = {
  busy: boolean;
  /** A new object for each name that was added. */
  added: { name: string } | null;
  refused: { name: string; error: Error } | null;
};

const atRest: AdderView = { busy: false, added: null, refused: null };

/**
 * Adds typed names one after the other. It outlives the field, so that a name
 * left there or still waiting is added after the page is closed.
 */
export function createNameAdder({
  send,
  isFinal,
}: {
  send(name: string): Promise<unknown>;
  /** Whether sending the same name again cannot help. */
  isFinal(error: Error): boolean;
}) {
  let now = atRest;
  const listeners = new Set<() => void>();
  let tell: ((name: string, error: Error) => void) | null = null;
  let isOpen = false;
  let waiting: string[] = [];
  let sending: string | null = null;
  let person = 0;

  const show = (next: Partial<AdderView>) => {
    now = { ...now, ...next };
    for (const listener of listeners) listener();
  };

  const run = async () => {
    const sentFor = person;
    let name = waiting.shift();
    while (name !== undefined) {
      sending = name;
      show({ busy: true });
      try {
        await send(name);
        if (person !== sentFor) return;
        if (isOpen) show({ added: { name } });
      } catch (error) {
        if (person !== sentFor) return;
        if (isOpen) show({ refused: { name, error: error as Error } });
        else tell?.(name, error as Error);
      }
      name = waiting.shift();
    }
    sending = null;
    show({ busy: false });
  };

  const add = (name: string) => {
    if (name === sending || waiting.includes(name)) return;
    waiting.push(name);
    show({ refused: null });
    if (sending === null) void run();
  };

  return {
    view: () => now,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    add,
    /** What was refused is no longer said once something else is typed. */
    dismiss() {
      if (now.refused) show({ refused: null });
    },
    /**
     * For the page with the field, which calls the returned function with what
     * the field holds as it closes. What is refused from then on goes to
     * `refused`.
     */
    open(refused: (name: string, error: Error) => void) {
      isOpen = true;
      tell = refused;
      return (left: string) => {
        isOpen = false;
        const name = left.trim();
        const last = now.refused;
        if (name && !(last?.name === name && isFinal(last.error))) add(name);
        show({ added: null, refused: null });
      };
    },
    /** Someone else comes: nothing of this person's may be sent or shown. */
    reset() {
      person++;
      waiting = [];
      sending = null;
      show(atRest);
    },
  };
}
