import { afterEach, beforeEach, expect, it, vi } from "vitest";

const app = vi.hoisted(() => ({
  listeners: new Set<(state: string) => void>(),
}));
vi.mock("react-native", () => ({
  AppState: {
    addEventListener: (_: string, listener: (state: string) => void) => {
      app.listeners.add(listener);
      return { remove: () => app.listeners.delete(listener) };
    },
  },
}));

const { subscribeToday } = await import("./use-today.ts");

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 31, 23, 59, 50) });
});
afterEach(() => vi.useRealTimers());

it("tells of every new day while the app is open", () => {
  const heard = vi.fn();
  const stop = subscribeToday(heard);
  vi.advanceTimersByTime(9_000);
  expect(heard).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1_000);
  expect(heard).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(24 * 3_600_000);
  expect(heard).toHaveBeenCalledTimes(2);

  stop();
  vi.advanceTimersByTime(24 * 3_600_000);
  expect(heard).toHaveBeenCalledTimes(2);
});

it("asks again when the app comes back to the front", () => {
  const heard = vi.fn();
  const stop = subscribeToday(heard);
  for (const listener of app.listeners) listener("background");
  expect(heard).not.toHaveBeenCalled();
  for (const listener of app.listeners) listener("active");
  expect(heard).toHaveBeenCalledTimes(1);
  stop();
  expect(app.listeners.size).toBe(0);
});

it("waits for the next midnight again after a sleep in which its timer stood still", () => {
  const heard = vi.fn();
  const stop = subscribeToday(heard);
  vi.setSystemTime(new Date(2027, 0, 1, 23, 59, 30));
  for (const listener of app.listeners) listener("active");
  expect(heard).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(29_000);
  expect(heard).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(1_000);
  expect(heard).toHaveBeenCalledTimes(2);
  stop();
});
