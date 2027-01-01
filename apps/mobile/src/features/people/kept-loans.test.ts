import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { clock } from "../shell/clock.ts";
import { createKeptLoans } from "./kept-loans.ts";

const foldMs = 520;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

test("two cards given back one after the other fold away each in its own time", () => {
  const kept = createKeptLoans(clock, foldMs);
  kept.keep("dune");
  kept.keep("emma");
  expect(kept.view().ids).toEqual(["dune", "emma"]);

  kept.fold("dune");
  expect(kept.view().ids).toEqual(["dune", "emma"]);
  expect(kept.view().folding).toEqual(new Set(["dune"]));
  vi.advanceTimersByTime(foldMs);
  expect(kept.view().ids).toEqual(["emma"]);
  expect(kept.view().folding).toEqual(new Set());
});

test("one taken back is let go without folding", () => {
  const kept = createKeptLoans(clock, foldMs);
  kept.keep("dune");
  kept.release("dune");
  // The button reports the end of its offer after an undo too.
  kept.fold("dune");
  expect(kept.view()).toEqual({ ids: [], folding: new Set() });
});

test("the list hears only of what changes, and keeps its ids while one folds", () => {
  const kept = createKeptLoans(clock, foldMs);
  const heard = vi.fn();
  const stop = kept.subscribe(heard);
  kept.fold("dune");
  kept.release("dune");
  expect(heard).not.toHaveBeenCalled();
  kept.keep("dune");
  const { ids } = kept.view();
  kept.fold("dune");
  expect(kept.view().ids).toBe(ids);
  expect(heard).toHaveBeenCalledTimes(2);
  stop();
  vi.advanceTimersByTime(foldMs);
  expect(heard).toHaveBeenCalledTimes(2);
});
