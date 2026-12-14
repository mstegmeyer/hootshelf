/** Where the "Get started" card keeps what only this browser knows. */
export const gettingStartedKey = "library.gettingStarted";

export type GettingStartedState = {
  /** The card was dismissed with "Hide". */
  hidden: boolean;
  /** The phone step was followed; there is no data to check it by. */
  phoneOpened: boolean;
  /**
   * This browser has seen the household still setting up: a step with data
   * behind it (people, places or books) was open. Until then a household that
   * is already set up never sees the card for the phone step alone.
   */
  seenOpen: boolean;
};

type StorageLike = Pick<Storage, "getItem" | "setItem">;

export function readGettingStarted(storage: StorageLike): GettingStartedState {
  let stored: unknown;
  try {
    stored = JSON.parse(storage.getItem(gettingStartedKey) ?? "{}");
  } catch {
    stored = {};
  }
  const value =
    stored && typeof stored === "object"
      ? (stored as Record<string, unknown>)
      : {};
  return {
    hidden: value.hidden === true,
    phoneOpened: value.phoneOpened === true,
    seenOpen: value.seenOpen === true,
  };
}

export function writeGettingStarted(
  storage: StorageLike,
  changes: Partial<GettingStartedState>,
): GettingStartedState {
  const next = { ...readGettingStarted(storage), ...changes };
  storage.setItem(gettingStartedKey, JSON.stringify(next));
  return next;
}

export type GettingStartedStep = "people" | "places" | "books" | "phone";

/**
 * The card's steps in order with whether each is done. "people" is for admins
 * only, because only they can add users.
 */
export function gettingStartedSteps({
  isAdmin,
  userCount,
  summary,
  phoneOpened,
}: {
  isAdmin: boolean;
  userCount: number;
  summary: { books: number; locations: number };
  phoneOpened: boolean;
}): { step: GettingStartedStep; done: boolean }[] {
  return [
    ...(isAdmin ? [{ step: "people" as const, done: userCount > 1 }] : []),
    { step: "places", done: summary.locations > 0 },
    { step: "books", done: summary.books > 0 },
    { step: "phone", done: phoneOpened },
  ];
}

/** Whether a step that is checked by the household's data is still open. */
export function hasOpenDataStep(
  steps: { step: GettingStartedStep; done: boolean }[],
): boolean {
  return steps.some(({ step, done }) => step !== "phone" && !done);
}

/**
 * Whether the card shows: only to a browser that has seen the household
 * setting up, until every step is done or the card is hidden.
 */
export function showsGettingStarted(
  state: Pick<GettingStartedState, "hidden" | "seenOpen">,
  steps: { step: GettingStartedStep; done: boolean }[],
): boolean {
  if (state.hidden) return false;
  if (!state.seenOpen && !hasOpenDataStep(steps)) return false;
  return !steps.every(({ done }) => done);
}
