import { afterEach, expect, it, vi } from "vitest";
import { percent, todayIso } from "./queries";

afterEach(() => {
  vi.useRealTimers();
});

it("rounds progress to whole percent and stops at 100", () => {
  expect(percent(1, 3)).toBe(33);
  expect(percent(2, 3)).toBe(67);
  expect(percent(412, 400)).toBe(100);
});

it("gives the reader's date, not the UTC one", () => {
  vi.useFakeTimers({ now: new Date(2026, 0, 1, 0, 30) });

  expect(todayIso()).toBe("2026-01-01");
});
