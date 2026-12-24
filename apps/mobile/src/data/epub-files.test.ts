import { fileMarks } from "@hootshelf/core";
import { expect, test } from "vitest";
import { buildEpub } from "../../../server/src/test/epub.ts";
import { filesOf, unpackedSizes } from "./epub-files.ts";

const type = "application/xhtml+xml";
const epub = buildEpub({
  title: "Emma",
  files: [
    { id: "one", href: "one.xhtml", type, text: "a".repeat(3000) },
    { id: "two", href: "part zwölf.xhtml", type, text: "b".repeat(1000) },
  ],
});

/** The archive with a comment after its directory. */
function commented(bytes: Uint8Array, comment: string) {
  const out = new Uint8Array(bytes.length + comment.length);
  out.set(bytes);
  out.set(new TextEncoder().encode(comment), bytes.length);
  out[bytes.length - 2] = comment.length;
  return out;
}

const sizesOf = (bytes: Uint8Array) =>
  unpackedSizes(
    (offset, length) => bytes.slice(offset, offset + length),
    bytes.length,
  );

test("reads the unpacked sizes from the archive's directory", () => {
  for (const bytes of [epub, commented(epub, "Made by hand")]) {
    const sizes = sizesOf(bytes);
    expect(sizes.get("mimetype")).toBe("application/epub+zip".length);
    expect(sizes.get("OEBPS/one.xhtml")).toBe(3000);
    expect(sizes.get("OEBPS/part zwölf.xhtml")).toBe(1000);
  }
});

test("has no sizes for what is no archive or is cut off", () => {
  expect(sizesOf(new TextEncoder().encode("not a book")).size).toBe(0);
  expect(sizesOf(epub.slice(-60)).size).toBe(0);
});

test("weighs Readium's files by those sizes", () => {
  const positions = [
    { href: "OEBPS/one.xhtml", fraction: 0 },
    { href: "OEBPS/part%20zw%C3%B6lf.xhtml", fraction: 0.5 },
    { href: "OEBPS/part%20zw%C3%B6lf.xhtml", fraction: 0.75 },
  ];
  expect(filesOf(positions, sizesOf(epub))).toEqual(
    fileMarks([
      { href: "OEBPS/one.xhtml", size: 3000 },
      { href: "OEBPS/part%20zw%C3%B6lf.xhtml", size: 1000 },
    ]),
  );
});

test("keeps Readium's own count when a size is missing", () => {
  const positions = [
    { href: "OEBPS/one.xhtml", fraction: 0 },
    { href: "OEBPS/lost.xhtml", fraction: 0.5 },
  ];
  expect(filesOf(positions, sizesOf(epub))).toBe(positions);
});
