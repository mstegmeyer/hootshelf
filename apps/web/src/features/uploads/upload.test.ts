import { describe, expect, it } from "vitest";
import { audioFilesOf, fingerprint, nextPiece } from "./upload.ts";

describe("audioFilesOf", () => {
  it("keeps the audio files of a folder under their relative names", () => {
    const files = [
      { name: "cover.jpg", webkitRelativePath: "Book/cover.jpg", size: 10 },
      { name: "01.mp3", webkitRelativePath: "Book/CD1/01.mp3", size: 20 },
    ];
    expect(audioFilesOf(files)).toEqual([{ name: "CD1/01.mp3", index: 1 }]);
  });

  it("uses the plain name for chosen files and sorts by name", () => {
    const files = [
      { name: "10 b.m4a", size: 1 },
      { name: "notes.txt", size: 1 },
      { name: "2 a.MP3", size: 1 },
      { name: "book.m4b", webkitRelativePath: "", size: 1 },
    ];
    expect(audioFilesOf(files)).toEqual([
      { name: "2 a.MP3", index: 2 },
      { name: "10 b.m4a", index: 0 },
      { name: "book.m4b", index: 3 },
    ]);
  });
});

describe("fingerprint", () => {
  const a = { name: "a.mp3", size: 1 };
  const b = { name: "b.mp3", size: 2 };

  it("does not depend on the order", () => {
    expect(fingerprint([a, b])).toBe(fingerprint([b, a]));
  });

  it("changes with a size or a name", () => {
    expect(fingerprint([a, b])).not.toBe(fingerprint([a, { ...b, size: 3 }]));
    expect(fingerprint([a, b])).not.toBe(
      fingerprint([a, { ...b, name: "c.mp3" }]),
    );
  });
});

describe("nextPiece", () => {
  it("starts at the beginning of a new file", () => {
    expect(nextPiece(undefined, 20_000_000)).toEqual({
      offset: 0,
      end: 8_388_608,
    });
  });

  it("continues where the server stopped, up to the end", () => {
    expect(
      nextPiece({ size: 16_777_216, complete: false }, 20_000_000),
    ).toEqual({ offset: 16_777_216, end: 20_000_000 });
  });

  it("has nothing left once the file is complete", () => {
    expect(nextPiece({ size: 20_000_000, complete: true }, 20_000_000)).toBe(
      null,
    );
  });
});
