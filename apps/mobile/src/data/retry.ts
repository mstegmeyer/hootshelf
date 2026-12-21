import { heldUntil } from "./sync.ts";

/** How often a run retries while the server cannot be reached at all. */
export const unreachableRetryMs = 30_000;

const shortestDelayMs = 1_000;

/**
 * In how many milliseconds the next run should start on its own, given the
 * oldest waiting change: when its hold-back ends, or after
 * `unreachableRetryMs` when it is not held. Null when nothing waits.
 */
export function retryDelayMs(
  first: { failures: number; lastAttemptAt: number | null } | null,
  now: number,
): number | null {
  if (first === null) return null;
  const held = heldUntil(first) - now;
  return Math.max(held > 0 ? held : unreachableRetryMs, shortestDelayMs);
}
