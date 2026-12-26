import { describe, expect, it } from "vitest";
import { closeMatches, closeWordsIn, editDistance } from "./close-match.ts";

const books = [
  {
    id: "potter",
    text: "Harry Potter and the Sorcerer's Stone\nJ. K. Rowling",
  },
  { id: "schwarm", text: "Der Schwarm\nFrank Schätzing" },
  { id: "dune", text: "Dune\nFrank Herbert" },
  { id: "rose", text: "Der Name der Rose\nUmberto Eco" },
  { id: "hobbit", text: "The Hobbit\nJ. R. R. Tolkien" },
];

describe("editDistance", () => {
  it.each([
    ["potter", "potter", 0],
    ["poter", "potter", 1],
    ["pottre", "potter", 1],
    ["potzer", "potter", 1],
    ["ptoter", "potter", 1],
    ["herbrt", "herbert", 1],
    ["sorcrer", "sorcerer", 1],
    ["", "abc", 3],
    ["ca", "abc", 3],
  ])("from %j to %j is %i", (a, b, distance) => {
    expect(editDistance(a, b)).toBe(distance);
  });

  it("stops past the most it is asked for", () => {
    expect(editDistance("abcdef", "uvwxyz", 1)).toBe(2);
    expect(editDistance("a", "abcdef", 2)).toBe(3);
  });
});

describe("closeMatches", () => {
  it("finds a title with a typo", () => {
    expect(closeMatches("harry poter", books, 5)).toEqual(["potter"]);
    expect(closeMatches("hobit", books, 5)).toEqual(["hobbit"]);
  });

  it("finds a title with two letters swapped", () => {
    expect(closeMatches("hrary potter", books, 5)).toEqual(["potter"]);
  });

  it("finds a word with a letter missing", () => {
    expect(closeMatches("tolkin", books, 5)).toEqual(["hobbit"]);
  });

  it("allows two edits in long words", () => {
    expect(closeMatches("sorcrerr", books, 5)).toEqual(["potter"]);
    expect(closeMatches("rowlinx", books, 5)).toEqual(["potter"]);
    expect(closeMatches("rowlnx", books, 5)).toEqual([]);
  });

  it("folds umlauts and accents on both sides", () => {
    expect(closeMatches("Schätzin", books, 5)).toEqual(["schwarm"]);
    expect(closeMatches("schatzimg", books, 5)).toEqual(["schwarm"]);
  });

  it("matches the words in any order, across title and author", () => {
    expect(closeMatches("poter harry", books, 5)).toEqual(["potter"]);
    expect(closeMatches("rowlng potter", books, 5)).toEqual(["potter"]);
  });

  it("needs three-letter words exactly and skips shorter ones", () => {
    expect(closeMatches("eco", books, 5)).toEqual(["rose"]);
    expect(closeMatches("ecp", books, 5)).toEqual([]);
    expect(closeMatches("a dnue", books, 5)).toEqual(["dune"]);
    expect(closeMatches("de", books, 5)).toEqual([]);
  });

  it("lets the last word start a word of the text", () => {
    expect(closeMatches("harry pot", books, 5)).toEqual(["potter"]);
    expect(closeMatches("pot harry", books, 5)).toEqual([]);
  });

  it("ranks by distance, then by text, and keeps the best", () => {
    expect(closeMatches("frank", books, 5)).toEqual(["schwarm", "dune"]);
    expect(closeMatches("frabk", books, 1)).toEqual(["schwarm"]);
    const entries = [
      { id: "far", text: "Sorcerer" },
      { id: "near", text: "Sorcrer" },
    ];
    expect(closeMatches("sorcrer", entries, 5)).toEqual(["near", "far"]);
  });

  it("finds nothing when no word is close", () => {
    expect(closeMatches("cryptonomicon", books, 5)).toEqual([]);
    expect(closeMatches("harry stephenson", books, 5)).toEqual([]);
    expect(closeMatches("", books, 5)).toEqual([]);
    expect(closeMatches("!!", books, 5)).toEqual([]);
  });
});

describe("closeWordsIn", () => {
  it("finds close words with the tolerance of Did you mean", () => {
    const words = [
      "tiefen",
      "tiefer",
      "tief",
      "schnee",
      "im",
      "in",
      "verlorenen",
    ];
    expect(closeWordsIn("tiefer", words)).toEqual(["tiefen"]);
    expect(closeWordsIn("im", words)).toEqual([]);
    expect(closeWordsIn("verlorener", words)).toEqual(["verlorenen"]);
  });

  it("agrees with the plain edit distance", () => {
    const words = (
      "a in im ab tief tiefe tiefen tiefer teifer ties stief schnee schne " +
      "schene schnell verloren verlorene verlorener verlorenen verlroenen " +
      "verborgenen erfroren gefroren wald wild bald walde nacht macht acht " +
      "naht sturm strumpf turm wurm haus maus hause aus berg burg zwerg " +
      "morgen sorgen borgen orgel 1984 1985 19840 aaaa bbbb abab baba"
    ).split(" ");
    for (const word of words) {
      const max = word.length >= 8 ? 2 : word.length >= 4 ? 1 : 0;
      const near = words.filter(
        (other) =>
          max > 0 && other !== word && editDistance(word, other) <= max,
      );
      expect(closeWordsIn(word, words), word).toEqual(near);
    }
  });
});
