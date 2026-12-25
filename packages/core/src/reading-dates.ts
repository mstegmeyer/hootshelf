/** The days of a finished read-through; null means the user does not remember. */
export type ReadingDates = { startedOn: string | null; endedOn: string | null };

/** Whether a read-through would end before it started. */
export function endsBeforeStart(
  startedOn: string | null,
  endedOn: string | null,
): boolean {
  return startedOn !== null && endedOn !== null && endedOn < startedOn;
}

/**
 * The dates to save, in an order the server accepts: it checks each one alone
 * against the other as saved so far, so a start date past the saved finish
 * date has to wait until the finish date has moved.
 */
export function dateSteps(
  saved: ReadingDates,
  next: ReadingDates,
): ("start" | "finish")[] {
  const start = next.startedOn !== saved.startedOn ? ["start" as const] : [];
  const finish = next.endedOn !== saved.endedOn ? ["finish" as const] : [];
  return endsBeforeStart(next.startedOn, saved.endedOn)
    ? [...finish, ...start]
    : [...start, ...finish];
}
