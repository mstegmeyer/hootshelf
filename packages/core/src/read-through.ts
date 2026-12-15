/**
 * Whether setting a reading status starts a new read-through: when the user
 * has none yet, their latest is finished, or it is abandoned and they now
 * want the book again. Otherwise the latest read-through changes status.
 */
export function startsNewReadThrough(
  current:
    | { status: "want" | "reading" | "read" | "abandoned" }
    | null
    | undefined,
  status: "want" | "reading" | "abandoned",
): boolean {
  return (
    !current ||
    current.status === "read" ||
    (current.status === "abandoned" && status === "want")
  );
}
