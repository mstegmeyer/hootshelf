import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Activity, createActivities } from "./activities";

const activity = (id: string, more: Partial<Activity> = {}): Activity => ({
  id,
  kind: "transcript",
  title: id,
  share: 0,
  waiting: 0,
  state: "running",
  open: null,
  ...more,
});

describe("activities", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("keeps the order in which they started", () => {
    const { set, get } = createActivities();
    set(activity("a"));
    set(activity("b"));
    set(activity("a", { share: 0.5 }));
    expect(get()).toEqual([activity("a", { share: 0.5 }), activity("b")]);
  });

  it("tells its listeners once for each change", () => {
    const { set, remove, subscribe } = createActivities();
    const listener = vi.fn();
    const unsubscribe = subscribe(listener);
    set(activity("a"));
    expect(listener).toHaveBeenCalledTimes(1);
    set(activity("a", { share: 0.5 }));
    expect(listener).toHaveBeenCalledTimes(2);
    remove("a");
    expect(listener).toHaveBeenCalledTimes(3);
    remove("a");
    expect(listener).toHaveBeenCalledTimes(3);
    unsubscribe();
    set(activity("a"));
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it("gives the same list until something changes", () => {
    const { set, get } = createActivities();
    set(activity("a"));
    expect(get()).toBe(get());
  });

  it("forgets what is done after a minute, and what failed never", () => {
    const { set, get } = createActivities();
    set(activity("a", { state: "done" }));
    set(activity("b", { state: "failed" }));
    vi.advanceTimersByTime(59_000);
    expect(get()).toHaveLength(2);
    vi.advanceTimersByTime(1000);
    expect(get().map(({ id }) => id)).toEqual(["b"]);
  });

  it("keeps what starts anew after it was done", () => {
    const { set, get } = createActivities();
    set(activity("a", { state: "done" }));
    vi.advanceTimersByTime(30_000);
    set(activity("a"));
    vi.advanceTimersByTime(60_000);
    expect(get()).toEqual([activity("a")]);
  });
});
