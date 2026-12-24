// The files of an EPUB by their unpacked size, which only its zip directory
// tells: Readium weighs a file by its packed one (see `fileMarks` in core).

import { fileMarks, normalizeHref, type PositionMark } from "@hootshelf/core";

type Read = (offset: number, length: number) => Uint8Array;

const endSignature = 0x06054b50;
const entrySignature = 0x02014b50;
const endLength = 22;
const entryLength = 46;
const longestComment = 0xffff;
/** Stands for a number kept elsewhere, in archives beyond 4 GB. */
const elsewhere = 0xffffffff;

const viewOf = (bytes: Uint8Array) =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** A name's bytes as UTF-8; null for one in another encoding. */
function nameOf(bytes: Uint8Array) {
  const escaped = Array.from(
    bytes,
    (byte) => `%${byte.toString(16).padStart(2, "0")}`,
  );
  try {
    return decodeURIComponent(escaped.join(""));
  } catch {
    return null;
  }
}

/** The unpacked size of each file of a zip archive of `size` bytes; empty when it cannot be read. */
export function unpackedSizes(read: Read, size: number): Map<string, number> {
  const sizes = new Map<string, number>();
  const tailAt = Math.max(0, size - endLength - longestComment);
  const tail = viewOf(read(tailAt, size - tailAt));
  let end = tail.byteLength - endLength;
  while (end >= 0 && tail.getUint32(end, true) !== endSignature) end--;
  if (end < 0) return sizes;
  const directoryLength = tail.getUint32(end + 12, true);
  const directoryAt = tail.getUint32(end + 16, true);
  if (directoryAt + directoryLength > size) return sizes;

  const bytes = read(directoryAt, directoryLength);
  const directory = viewOf(bytes);
  let at = 0;
  while (
    at + entryLength <= bytes.length &&
    directory.getUint32(at, true) === entrySignature
  ) {
    const unpacked = directory.getUint32(at + 24, true);
    const nameEnd = at + entryLength + directory.getUint16(at + 28, true);
    const name = nameOf(bytes.subarray(at + entryLength, nameEnd));
    if (name !== null && unpacked !== elsewhere) sizes.set(name, unpacked);
    at =
      nameEnd +
      directory.getUint16(at + 30, true) +
      directory.getUint16(at + 32, true);
  }
  return sizes;
}

/** Where the files of Readium's `positions` start; the positions themselves when a size is missing. */
export function filesOf(
  positions: PositionMark[],
  sizes: ReadonlyMap<string, number>,
): PositionMark[] {
  const hrefs = [...new Set(positions.map(({ href }) => href))];
  const files = hrefs.flatMap((href) => {
    const size = sizes.get(normalizeHref(href));
    return size === undefined ? [] : [{ href, size }];
  });
  return files.length === hrefs.length ? fileMarks(files) : positions;
}
