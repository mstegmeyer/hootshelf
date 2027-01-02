/** The timers of the platform, which this package does not know. */
export type Clock = {
  set(run: () => void, ms: number): unknown;
  clear(timer: unknown): void;
};

/**
 * How long each step lasts, in milliseconds. Whoever listens to a screen reader
 * needs longer to find "Undo".
 */
export const actionTimes = {
  spinner: 300,
  done: 1500,
  undo: 6000,
  held: 10_000,
  heldWithScreenReader: 30_000,
} as const;

export type ActionPhase =
  "idle" | "pressed" | "working" | "done" | "undo" | "undone" | "failed";

export type ActionView = { phase: ActionPhase; error: Error | null };

type ActionOptions<T> = {
  run(): Promise<T>;
  undo?(result: T): Promise<unknown>;
  /** Whether this result can be taken back; if not, only "done" shows. */
  canUndo?(result: T): boolean;
  /**
   * Whether trying again cannot help. The button does not offer it then but
   * starts over after a moment, and `failedAway` has to tell why.
   */
  isFinal?(error: Error): boolean;
  /** The data is final: the offer to undo is over or was used, or there is none. */
  settled?(result: T): void;
  /**
   * The button is gone while its undo is still on offer. The undo passed on
   * runs once, however often it is called. It rejects when it fails, and can
   * then be called again.
   */
  left?(undo: () => Promise<void>): void;
  /** Something failed that the button cannot show, being gone or starting over. */
  failedAway?(error: Error): void;
  clock: Clock;
  undoMs?: number;
  /**
   * Whether the offer to undo runs out, asked when it is made. Otherwise it
   * stands until it is taken, `endOffer` is called or the button is gone.
   */
  runsOut?(): boolean;
};

/** What happens by itself when a phase has lasted long enough. */
type Next = { run: () => void; after: number };

const takesPress = (phase: ActionPhase) =>
  phase === "idle" || phase === "undo" || phase === "failed";

/**
 * What one button goes through from the press to the end of its undo. A press
 * while it is working, done or undone does nothing, so a double click neither
 * runs the action twice nor takes it back, nor runs it again after an undo.
 */
export function createAction<T>({
  run,
  undo,
  canUndo = () => true,
  isFinal = () => false,
  settled,
  left,
  failedAway,
  clock,
  undoMs = actionTimes.undo,
  runsOut = () => true,
}: ActionOptions<T>) {
  const listeners = new Set<() => void>();
  let view: ActionView = { phase: "idle", error: null };
  let timer: unknown;
  let hasLeft = false;
  let isResting = false;
  let isOfferEnded = false;
  type Offer = { result: T; isOpen: boolean; undo(): Promise<unknown> };
  let offer: Offer | null = null;

  const isUnderWay = () => view.phase === "pressed" || view.phase === "working";

  const show = (
    phase: ActionPhase,
    next?: Next,
    error: Error | null = null,
  ) => {
    clock.clear(timer);
    // Before the listeners, which may press or leave at once.
    timer = next && clock.set(next.run, next.after);
    view = { phase, error };
    for (const listener of listeners) listener();
  };

  const finish = () => {
    const ended = offer;
    offer = null;
    show("idle");
    if (ended) settled?.(ended.result);
    return ended;
  };

  const leave = () => {
    hasLeft = true;
    if (isUnderWay() || view.phase === "idle") return;
    const ended = finish();
    if (!ended?.isOpen) return;
    const takeBack = async () => {
      await ended.undo();
      settled?.(ended.result);
    };
    let undoing: Promise<void> | null = null;
    left?.(() => {
      undoing ??= takeBack().catch((error) => {
        undoing = null;
        throw error;
      });
      return undoing;
    });
  };

  const offerUndo = () => {
    if (runsOut()) show("undo", { run: finish, after: undoMs });
    else if (isOfferEnded) finish();
    else show("undo");
  };

  const endOffer = () => {
    isOfferEnded = true;
    if (view.phase === "undo" && timer === undefined) finish();
  };

  const succeed = (result: T) => {
    const isOpen = !!undo && canUndo(result);
    if (undo) offer = { result, isOpen, undo: () => undo(result) };
    show("done", { run: isOpen ? offerUndo : finish, after: actionTimes.done });
    if (!undo) settled?.(result);
    if (hasLeft) leave();
  };

  const succeedUndo = (result: T) => {
    offer = null;
    show("undone", { run: finish, after: actionTimes.done });
    settled?.(result);
    if (hasLeft) leave();
  };

  /** A second click on what has just ended must not start it over. */
  const rest = () => {
    isResting = true;
    clock.set(() => {
      isResting = false;
    }, actionTimes.done);
  };

  const fail = (error: Error) => {
    if (hasLeft || isFinal(error)) {
      finish();
      if (isFinal(error)) rest();
      failedAway?.(error);
    } else {
      show("failed", undefined, error);
    }
  };

  const attempt = async <Answer>(
    step: () => Promise<Answer>,
    succeeded: (answer: Answer) => void,
  ) => {
    // React's StrictMode leaves and comes back: a button that is pressed is there.
    hasLeft = false;
    isOfferEnded = false;
    show("pressed", {
      run: () => show("working"),
      after: actionTimes.spinner,
    });
    let answer: Answer;
    try {
      answer = await step();
    } catch (error) {
      fail(error as Error);
      return;
    }
    succeeded(answer);
  };

  return {
    press() {
      if (isResting || !takesPress(view.phase)) return;
      const taken = offer;
      if (taken) attempt(taken.undo, () => succeedUndo(taken.result));
      else attempt(run, succeed);
    },
    leave,
    /**
     * Ends an offer to undo that would not run out, also one that the last
     * press has yet to lead to.
     */
    endOffer,
    view: () => view,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
