import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { afterActive, whenActive, whenInterrupted } from "./while-active.ts";

const app = vi.hoisted(() => ({
  currentState: "active",
  listeners: new Set<(state: string) => void>(),
}));

vi.mock("react-native", () => ({
  AppState: {
    get currentState() {
      return app.currentState;
    },
    addEventListener: (_: string, listener: (state: string) => void) => {
      app.listeners.add(listener);
      return { remove: () => app.listeners.delete(listener) };
    },
  },
}));

const become = (state: string) => {
  app.currentState = state;
  for (const listener of [...app.listeners]) listener(state);
};
const over = vi.fn();
const resumed = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  app.currentState = "active";
  app.listeners.clear();
});

afterEach(() => {
  vi.useRealTimers();
});

it("lets the time run only while the app is active", () => {
  afterActive(6_000, over, resumed);
  vi.advanceTimersByTime(2_000);
  become("inactive");
  become("background");
  vi.advanceTimersByTime(60_000);
  expect(over).not.toHaveBeenCalled();
  become("active");
  expect(resumed).toHaveBeenCalledExactlyOnceWith(4_000);
  vi.advanceTimersByTime(3_999);
  expect(over).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(over).toHaveBeenCalledOnce();
});

it("starts with the app when that is in the background", () => {
  app.currentState = "background";
  afterActive(6_000, over, resumed);
  vi.advanceTimersByTime(60_000);
  become("active");
  vi.advanceTimersByTime(5_999);
  expect(over).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(over).toHaveBeenCalledOnce();
});

it("ends early", () => {
  const end = afterActive(6_000, over, resumed);
  end();
  become("background");
  become("active");
  vi.advanceTimersByTime(60_000);
  expect(over).not.toHaveBeenCalled();
  expect(app.listeners.size).toBe(0);
});

it("tells at once, or once the app is back", () => {
  whenActive(over);
  expect(over).toHaveBeenCalledOnce();
  become("background");
  whenActive(over);
  const stop = whenActive(over);
  stop();
  expect(over).toHaveBeenCalledOnce();
  become("active");
  become("background");
  become("active");
  expect(over).toHaveBeenCalledTimes(2);
});

it("ends a drag once anything comes in front of the app", () => {
  const end = vi.fn();
  const stop = whenInterrupted(end);
  become("active");
  expect(end).not.toHaveBeenCalled();
  // A call or the app switcher, which may never put it in the background.
  become("inactive");
  expect(end).toHaveBeenCalledOnce();
  stop();
  expect(app.listeners.size).toBe(0);
});
