import { describe, expect, it } from "vitest";
import { sortDropped } from "./dropped-files";

const file = (path: string) => {
  const made = new File(["x"], path.split("/").pop() as string);
  if (path.includes("/")) {
    Object.defineProperty(made, "webkitRelativePath", { value: path });
  }
  return made;
};
const names = (files: File[]) => files.map(({ name }) => name);

describe("sortDropped", () => {
  it("makes one audiobook of a folder, one of the loose files", () => {
    const sorted = sortDropped(
      [
        "Heretics.epub",
        "Dune/02.mp3",
        "Dune/01.mp3",
        "Messiah/01.mp3",
        "loose.m4b",
        "loose.vtt",
        "cover.psd",
      ].map(file),
    );
    expect(names(sorted.ebooks)).toEqual(["Heretics.epub"]);
    expect(sorted.audiobooks.map(names)).toEqual([
      ["02.mp3", "01.mp3"],
      ["01.mp3"],
      ["loose.m4b", "loose.vtt"],
    ]);
    expect(names(sorted.refused)).toEqual(["cover.psd"]);
  });

  it("keeps the discs of a set together and refuses a transcript alone", () => {
    const sorted = sortDropped(
      ["Dune/CD 1/01.mp3", "Dune/CD 2/01.mp3", "a.vtt", "Dune/.DS_Store"].map(
        file,
      ),
    );
    expect(sorted.audiobooks).toHaveLength(1);
    expect(names(sorted.refused)).toEqual(["a.vtt"]);
  });
});
