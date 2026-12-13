import type { Clock } from "../clock.ts";

/**
 * A clock that stands still at `at` until a test moves it with `set` or
 * `advance`.
 */
export function testClock(at: number) {
  let now = at;
  const clock: Clock & {
    set: (to: number) => void;
    advance: (ms: number) => void;
  } = {
    now: () => now,
    set: (to) => {
      now = to;
    },
    advance: (ms) => {
      now += ms;
    },
  };
  return clock;
}
