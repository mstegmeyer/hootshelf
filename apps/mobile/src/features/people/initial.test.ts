import { expect, test } from "vitest";
import { initialOf } from "./initial.ts";

test.each([
  ["Lena", "L"],
  ["élodie", "É"],
  [" tom", "T"],
  ["E\u0301lodie", "E\u0301"],
  ["🦉 Owl", "🦉"],
  ["👩🏽‍🚀 Ada", "👩🏽‍🚀"],
  ["👨‍👩‍👧 Meiers", "👨‍👩‍👧"],
  ["❤️ Cem", "❤️"],
  ["🇩🇪 Jonas", "🇩🇪"],
  ["1️⃣ Ben", "1️⃣"],
  ["\u{1d4d0}da", "\u{1d4d0}"],
  ["", ""],
])("the picture of %j has %j", (name, initial) => {
  expect(initialOf(name)).toBe(initial);
});
