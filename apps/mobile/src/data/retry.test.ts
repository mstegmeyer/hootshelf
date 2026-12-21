import { expect, test } from "vitest";
import { retryDelayMs, unreachableRetryMs } from "./retry.ts";
import { holdBackMs } from "./sync.ts";

test("nothing waits, nothing is retried", () => {
  expect(retryDelayMs(null, 1_000)).toBeNull();
});

test("a change the server did not fail on is retried at the unreachable interval", () => {
  expect(retryDelayMs({ failures: 0, lastAttemptAt: 500 }, 1_000)).toBe(
    unreachableRetryMs,
  );
});

test("a held change is retried when its hold-back ends", () => {
  const now = 100_000;
  expect(retryDelayMs({ failures: 2, lastAttemptAt: now - 10_000 }, now)).toBe(
    holdBackMs(2) - 10_000,
  );
});

test("a change whose hold-back has ended falls back to the unreachable interval", () => {
  const now = 100_000;
  expect(
    retryDelayMs({ failures: 1, lastAttemptAt: now - holdBackMs(1) }, now),
  ).toBe(unreachableRetryMs);
});

test("a hold-back about to end still waits a second", () => {
  const now = 100_000;
  expect(
    retryDelayMs({ failures: 1, lastAttemptAt: now - holdBackMs(1) + 10 }, now),
  ).toBe(1_000);
});
