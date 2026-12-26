import { defaultPatterns, patternLayouts } from "@hootshelf/core";
import { describe, expect, it } from "vitest";
import {
  examplePath,
  lastValid,
  previewTree,
  type TreeNode,
} from "./preview-tree";
import { duneMessiah, whitePlague } from "./samples";

const seriesPatterns = patternLayouts[1]?.patterns ?? defaultPatterns;

const drawn = (nodes: TreeNode[]): string[] =>
  nodes.flatMap((n) => [
    `${n.name}${n.noSeries ? " *" : ""}${n.more ? ` +${n.more}` : ""}`,
    ...drawn(n.children).map((line) => `  ${line}`),
  ]);

describe("previewTree", () => {
  it("puts the e-books into their folders and marks those without a series", () =>
    expect(drawn(previewTree(seriesPatterns, "ebook"))).toEqual([
      "Fontane, Theodor",
      "  Effi Briest.pdf *",
      "Herbert, Frank",
      "  Dune",
      "    01 - Dune.epub",
      "    02 - Dune Messiah.epub",
      "  The White Plague.epub *",
    ]));

  it("shows one track per audiobook and marks the audiobook's folder", () =>
    expect(drawn(previewTree(seriesPatterns, "audiobook"))).toEqual([
      "Fontane, Theodor",
      "  Effi Briest.m4b *",
      "Herbert, Frank",
      "  Dune",
      "    01 - Dune.m4b",
      "    02 - Dune Messiah",
      "      01 - Chapter 1.mp3 +13",
      "  The White Plague *",
      "    01 - Prologue.mp3 +18",
    ]));

  it("marks nothing for a pattern without the series", () =>
    expect(drawn(previewTree(defaultPatterns, "ebook")).join()).not.toContain(
      "*",
    ));
});

describe("examplePath", () => {
  it.each([
    [
      "ebook",
      seriesPatterns.ebook,
      "Herbert, Frank/Dune/02 - Dune Messiah.epub",
    ],
    [
      "audiobook",
      seriesPatterns.audiobook,
      "Herbert, Frank/Dune/01 - Dune.m4b",
    ],
    [
      "tracks",
      seriesPatterns.tracks,
      "Herbert, Frank/Dune/02 - Dune Messiah/01 - Chapter 1.mp3",
    ],
  ] as const)("shows a sample for %s", (kind, pattern, path) =>
    expect(examplePath(kind, pattern)).toBe(path),
  );

  it("shows the sample asked for", () => {
    expect(examplePath("ebook", seriesPatterns.ebook, whitePlague)).toBe(
      "Herbert, Frank/The White Plague.epub",
    );
    expect(examplePath("ebook", "{title}", duneMessiah)).toBe(
      "Dune Messiah.epub",
    );
  });
});

describe("lastValid", () => {
  it("takes each pattern without a problem and keeps the others", () =>
    expect(
      lastValid(defaultPatterns, {
        ebook: "{title}",
        audiobook: "{titl",
        tracks: "{title}",
      }),
    ).toEqual({ ...defaultPatterns, ebook: "{title}" }));

  it("is the same object when nothing changes", () => {
    expect(lastValid(defaultPatterns, { ...defaultPatterns })).toBe(
      defaultPatterns,
    );
  });
});
