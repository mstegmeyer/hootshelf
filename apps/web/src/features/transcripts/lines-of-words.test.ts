import { describe, expect, it } from "vitest";
import { linesOf, withUntimed } from "./lines-of-words.ts";

/** Words of 400 ms, one every 500 ms. */
const said = (...texts: string[]) =>
  texts.map((text, i) => ({ start: i * 500, end: i * 500 + 400, text }));
const textsOf = (words: ReturnType<typeof said>, language = "de") =>
  linesOf(words, language).map((line) => line.text);
const lorem = (count: number) => Array.from({ length: count }, () => "lorem");

describe("linesOf", () => {
  it("closes a line at the end of a sentence, but not a short one", () => {
    const words = said("Ja.", ...lorem(3), "ipsum", "dolor.", "Und");
    expect(linesOf(words, "de")).toEqual([
      { start: 0, end: 2_900, text: "Ja. lorem lorem lorem ipsum dolor." },
      { start: 3_000, end: 3_400, text: "Und" },
    ]);
  });

  it("closes a line at a pause of 1.5 s", () => {
    const word = (start: number, text: string) => ({
      start,
      end: start + 400,
      text,
    });
    const words = [word(0, "Eins"), word(1_899, "zwei"), word(3_799, "drei")];
    expect(textsOf(words)).toEqual(["Eins zwei", "drei"]);
  });

  it("closes a line at a comma after 50 characters", () => {
    const words = said("Ach,", ...lorem(8), "nun,", "gut");
    expect(textsOf(words)).toEqual([`Ach, ${lorem(8).join(" ")} nun,`, "gut"]);
  });

  it("closes a line of 90 characters", () => {
    const [first, second] = textsOf(said(...lorem(20)));
    expect(first).toBe(lorem(16).join(" "));
    expect(second).toBe(lorem(4).join(" "));
  });

  it.each(["»Komm!«", "„Komm!“", "(Komm!)", '"Komm!"'])(
    "sees the end of a sentence in %s",
    (last) => {
      const words = said(...lorem(5), last, "Gut");
      expect(textsOf(words)).toEqual([`${lorem(5).join(" ")} ${last}`, "Gut"]);
    },
  );

  it.each(["ja", "zh"])("puts no spaces between words in %s", (language) => {
    const words = said(...Array.from({ length: 31 }, () => "あ"), "。", "い");
    expect(textsOf(words, language)).toEqual([`${"あ".repeat(31)}。`, "い"]);
  });

  it("trims the text", () => {
    expect(textsOf(said(" Ja ", " gut "))).toEqual(["Ja gut"]);
  });

  it("makes nothing of no words and of dots alone", () => {
    expect(linesOf([], "de")).toEqual([]);
    expect(linesOf(said("..."), "de")).toEqual([]);
  });
});

describe("withUntimed", () => {
  const word = (text: string, labels: number[] = [1]) => ({ text, labels });
  const mark = (text: string) => word(text, []);
  const texts = (words: ReturnType<typeof word>[], space = "") =>
    withUntimed(words, space).map((w) => w.text);

  it("puts a mark without a time of its own to the word before", () => {
    const words = [word("は"), mark("。"), mark("」"), word("い")];
    expect(texts(words)).toEqual(["は。」", "い"]);
    expect(texts([word("viens"), mark("?")], " ")).toEqual(["viens ?"]);
  });

  it("puts an opening mark to the word after", () => {
    const words = [mark("「"), word("は"), mark("。"), mark("「"), word("い")];
    expect(texts(words)).toEqual(["「は。", "「い"]);
  });

  it("keeps the labels of the word", () => {
    expect(withUntimed([mark("「"), word("は", [7])], "")).toEqual([
      { text: "「は", labels: [7] },
    ]);
  });
});
