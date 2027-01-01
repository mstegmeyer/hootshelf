type Listened = {
  status: string;
  startedOn: string | null;
  endedOn: string | null;
};

/**
 * What is being listened to, the last begun first, then what came to an end,
 * the latest first, and last what has no date.
 */
export function latestListened<T extends Listened>(
  listened: readonly T[],
): T[] {
  const day = (read: T) =>
    (read.status === "reading" ? read.startedOn : read.endedOn) ?? "";
  const isRunning = (read: T) => Number(read.status === "reading");
  return [...listened].sort(
    (a, b) => isRunning(b) - isRunning(a) || day(b).localeCompare(day(a)),
  );
}
