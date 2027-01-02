import type { ActionPhase } from "@hootshelf/core";
import { expect, test } from "vitest";
import { type ActionWord, actionWord, usualWords } from "./action-word.ts";

const wordsFor = (phases: ActionPhase[]) => {
  let word: ActionWord = "idle";
  return phases.map((phase) => {
    word = actionWord(phase, word);
    return word;
  });
};

test("the action's word stays until its answer is there", () => {
  expect(wordsFor(["idle", "pressed", "working", "done"])).toEqual([
    "idle",
    "idle",
    "idle",
    "done",
  ]);
});

test("a slow undo keeps saying Undo, not the action's word", () => {
  expect(
    wordsFor(["done", "undo", "pressed", "working", "undone", "idle"]),
  ).toEqual(["done", "undo", "undo", "undo", "undone", "idle"]);
});

test("a second try keeps saying Try again", () => {
  expect(wordsFor(["working", "failed", "pressed", "working"])).toEqual([
    "idle",
    "retry",
    "retry",
    "retry",
  ]);
});

test("a button without an undo keeps no room for that word", () => {
  expect(usualWords(false)).toEqual(["idle", "done"]);
  expect(usualWords(true)).toEqual(["idle", "done", "undo"]);
});
