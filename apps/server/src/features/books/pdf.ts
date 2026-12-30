import { inflateSync } from "node:zlib";

/** Far more than any object stream holds; guards against a bomb. */
const maxStreamBytes = 32 * 1024 * 1024;
/** The same for all the streams of one file together. */
const maxInflatedBytes = 128 * 1024 * 1024;

/**
 * Where the data of each object stream begins. One pass over the file: an
 * expression that looks from each `/ObjStm` for the end of its dictionary
 * takes quadratic time where that end is missing.
 */
function* objectStreamStarts(text: string) {
  let inObjectStream = false;
  for (const { index, 0: found, 1: type, 2: stream } of text.matchAll(
    /(\/Type\s*\/ObjStm\b)|>(>\s*stream\r?\n)?/g,
  )) {
    if (type) {
      inObjectStream = true;
      continue;
    }
    if (inObjectStream && stream) yield index + found.length;
    inObjectStream = false;
  }
}

/** Whether zlib's two-byte header is at `at`; cheaper than failing to inflate. */
const isZlib = (bytes: Buffer, at: number) =>
  at + 1 < bytes.length &&
  (bytes.readUInt8(at) & 0x0f) === 8 &&
  bytes.readUInt16BE(at) % 31 === 0;

/** The object streams, where PDF 1.5 and later may keep the page tree. */
function* objectStreams(bytes: Buffer, text: string) {
  let left = maxInflatedBytes;
  let end = 0;
  for (const start of objectStreamStarts(text)) {
    // Searched only once past the last one found, which keeps the total linear.
    if (end < start) end = text.indexOf("endstream", start);
    if (end < 0 || left <= 0) return;
    if (!isZlib(bytes, start)) continue;
    const limit = Math.min(maxStreamBytes, left);
    try {
      const inflated = inflateSync(bytes.subarray(start, end), {
        maxOutputLength: limit,
      });
      left -= inflated.length;
      yield inflated.toString("latin1");
    } catch {
      // Damaged, or too large: it may have inflated up to the limit.
      left -= limit;
    }
  }
}

/** The largest `/Count` of a `/Pages` dictionary in `text`. */
function pageTreeCount(text: string) {
  // What each open dictionary holds itself, without the ones inside it.
  const open: string[] = [];
  let from = 0;
  let count = 0;
  for (const { index, 0: mark } of text.matchAll(/<<|>>/g)) {
    if (open.length) open[open.length - 1] += text.slice(from, index);
    from = index + 2;
    if (mark === "<<") {
      open.push("");
      continue;
    }
    const own = open.pop();
    if (own && /\/Type\s*\/Pages\b/.test(own)) {
      count = Math.max(count, Number(/\/Count\s+(\d+)/.exec(own)?.[1] ?? 0));
    }
  }
  return count;
}

/** How many pages the PDF has; null when it cannot be read from the file. */
export function pdfPageCount(bytes: Buffer) {
  const text = bytes.toString("latin1");
  let count = pageTreeCount(text);
  for (const stream of objectStreams(bytes, text)) {
    count = Math.max(count, pageTreeCount(stream));
  }
  return count || null;
}
