import { expect, test } from "vitest";
import {
  followBook,
  isSettled,
  pagerPlace,
  settleMs,
  standOn,
  turnTo,
} from "./pager-math.ts";

test("says between which two books the pager stands", () => {
  expect(pagerPlace(0, 148, 3)).toEqual({ from: 0, to: 1, share: 0, near: 0 });
  expect(pagerPlace(222, 148, 3)).toEqual({
    from: 1,
    to: 2,
    share: 0.5,
    near: 2,
  });
});

test("stays within the books however far it is pulled", () => {
  expect(pagerPlace(-40, 148, 3)).toEqual({
    from: 0,
    to: 1,
    share: 0,
    near: 0,
  });
  expect(pagerPlace(900, 148, 3)).toEqual({
    from: 2,
    to: 2,
    share: 0,
    near: 2,
  });
  expect(pagerPlace(0, 148, 1)).toEqual({ from: 0, to: 0, share: 0, near: 0 });
});

test("keeps the book in the middle when others come or go", () => {
  const b = { id: "b", at: 1, changes: 0 };
  expect(followBook(b, ["a", "b", "c"])).toBe(b);
  expect(followBook(b, ["new", "a", "b", "c"])).toEqual({ ...b, at: 2 });
  expect(followBook(b, ["b", "c"])).toEqual({ ...b, at: 0 });
});

test("gives the next book the place of one that leaves, until it returns", () => {
  const next = followBook({ id: "b", at: 1, changes: 0 }, ["a", "c"]);
  expect(next).toEqual({ id: "c", at: 1, left: "b", changes: 1 });
  expect(followBook(next, ["a", "b", "c"])).toEqual({
    id: "b",
    at: 1,
    changes: 2,
  });
  // Swiped on, it stays where the finger left it.
  expect(followBook(turnTo(next, "a", 0), ["a", "b", "c"])).toEqual({
    id: "a",
    at: 0,
    changes: 1,
  });
});

test("stands on a book just started, also before it has arrived", () => {
  const a = { id: "a", at: 0, changes: 0 };
  expect(standOn(a, "c", ["a", "c"])).toEqual({ id: "c", at: 1, changes: 1 });
  const early = followBook(standOn(a, "c", ["a"]), ["a"]);
  expect(followBook(early, ["a", "c"])).toMatchObject({ id: "c", at: 1 });
});

test("clamps to the last book, and waits with none", () => {
  const last = followBook({ id: "b", at: 1, changes: 0 }, ["a"]);
  expect(last).toEqual({ id: "a", at: 0, left: "b", changes: 1 });
  const none = followBook({ id: "a", at: 0, changes: 0 }, []);
  expect(none).toEqual({ id: undefined, at: 0, left: "a", changes: 1 });
  expect(followBook(none, [])).toBe(none);
  expect(followBook(none, ["a"])).toEqual({ id: "a", at: 0, changes: 2 });
});

test("takes no press right after the book changed on its own", () => {
  expect(isSettled(-Infinity, 0)).toBe(true);
  expect(isSettled(1000, 1000 + settleMs - 1)).toBe(false);
  expect(isSettled(1000, 1000 + settleMs)).toBe(true);
});
