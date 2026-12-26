import { describe, expect, it } from "vitest";
import {
  isPhraseHit,
  isWordsHit,
  lineQuery,
  searchWords,
} from "./line-search.ts";

const w = searchWords;

describe("searchWords", () => {
  it("splits text into folded words", () => {
    expect(w("»Don't«, sagte Großvater Émile 1984.")).toEqual([
      "don",
      "t",
      "sagte",
      "grossvater",
      "emile",
      "1984",
    ]);
  });
});

describe("lineQuery", () => {
  it.each([
    ["ab", null],
    ["a b", null],
    ["!!!", null],
    ["a bc", ["a", "bc"]],
    ["Schnee", ["schnee"]],
  ])("forms a query from %j", (typed, words) => {
    expect(lineQuery(typed)).toEqual(words);
  });
});

describe("isPhraseHit", () => {
  it.each([
    ["tiefer schnee", "lag tiefer", "Schnee, so weit", true],
    ["tiefer schnee", "Schnee, so weit", "man sah", false],
    ["tiefer schn", "tiefer Schnee", "", true],
    ["tief schnee", "tiefer Schnee", "", false],
    ["weit man", "tiefer", "Schnee, so weit man sah", false],
  ])("phrase %j in %j / %j: %s", (typed, line, next, hit) => {
    expect(isPhraseHit(w(typed), w(line), w(next))).toBe(hit);
  });
});

describe("isWordsHit", () => {
  it("counts a line only when the hit begins in it", () => {
    const tests = ["tiefer", "schnee"].map((q) => (word: string) => word === q);
    expect(isWordsHit(tests, w("schnee und tiefer"), [])).toBe(true);
    expect(isWordsHit(tests, w("schnee"), w("tiefer"))).toBe(true);
    expect(isWordsHit(tests, w("schnee"), w("schnee tiefer"))).toBe(false);
    expect(isWordsHit(tests, w("schnee"), w("wald"))).toBe(false);
  });
});
