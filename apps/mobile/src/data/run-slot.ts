/** Whether a change may succeed when sent again later. */
export const isTransient = (status: number) =>
  status === 401 || status === 408 || status === 429 || status >= 500;

type Slot<Result, Target> = {
  current: Promise<Result>;
  /** The one further run that every call during `current` shares. */
  next?: Promise<Result>;
  /** The latest target requested for `next`. */
  nextTarget?: Target;
};

/**
 * Runs never overlap per owner: a call while one is in progress gets the
 * result of one further run that starts when that run ends, because the
 * running one may be past what the caller just changed; all calls during the
 * same run share that further run. `wipes` counts the owner's wipes: a
 * further run asked for before a wipe answers `stopped` instead of starting.
 */
export function createRunSlots<Owner extends object, Target, Result>(options: {
  run: (owner: Owner, target: Target) => Promise<Result>;
  wipes: (owner: Owner) => number;
  stopped: Result;
}) {
  const slots = new WeakMap<Owner, Slot<Result, Target>>();

  function startRun(owner: Owner, target: Target) {
    const slot: Slot<Result, Target> = {
      current: options.run(owner, target),
    };
    slots.set(owner, slot);
    // The slot stays while a further run is queued, so that a call between
    // the two runs joins it instead of starting a run that overlaps it.
    const settle = () => {
      if (slots.get(owner) === slot && !slot.next) slots.delete(owner);
    };
    slot.current.then(settle, settle);
    return slot;
  }

  function request(owner: Owner, target: Target): Promise<Result> {
    const slot = slots.get(owner);
    if (!slot) return startRun(owner, target).current;
    slot.nextTarget = target;
    if (slot.next) return slot.next;
    const wipesWhenAsked = options.wipes(owner);
    slot.next = slot.current
      .then(
        () => undefined,
        () => undefined,
      )
      .then(() =>
        options.wipes(owner) !== wipesWhenAsked
          ? options.stopped
          : startRun(owner, slot.nextTarget ?? target).current,
      );
    return slot.next;
  }

  /** Forgets the owner's runs, so that the next call starts afresh. */
  const reset = (owner: Owner) => void slots.delete(owner);

  return { request, reset };
}
