import { describe, expect, it } from "vitest";
import { wordExamples } from "./samples";

describe("wordExamples", () => {
  it("shows what each word stands for in Dune Messiah", () =>
    expect(wordExamples).toEqual({
      author: "Frank Herbert",
      author_sort: "Herbert, Frank",
      title: "Dune Messiah",
      series: "Dune",
      number: "02",
      year: "1969",
      language: "en",
      track: "01",
      track_title: "Chapter 1",
    }));
});
