import { inflateSync } from "node:zlib";

/** Far more than any object stream holds; guards against a bomb. */
const maxStreamBytes = 32 * 1024 * 1024;

/** The object streams, where PDF 1.5 and later may keep the page tree. */
function* objectStreams(bytes: Buffer, text: string) {
  for (const { index, 0: found } of text.matchAll(
    /\/Type\s*\/ObjStm\b[^>]*>>\s*stream\r?\n/g,
  )) {
    const start = index + found.length;
    const end = text.indexOf("endstream", start);
    try {
      yield inflateSync(bytes.subarray(start, end), {
        maxOutputLength: maxStreamBytes,
      }).toString("latin1");
    } catch {
      // Encrypted, or packed some other way.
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
