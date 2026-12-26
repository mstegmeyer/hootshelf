import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import type { Context } from "hono";
import { ApiError } from "../../api/errors.ts";

export type ByteRange = { start: number; end: number };

export function byteRange(
  header: string | undefined,
  size: number,
): ByteRange | "all" | "unsatisfiable" {
  const match = header?.match(/^bytes=(\d*)-(\d*)$/);
  if (!match) return "all";
  const [, from = "", to = ""] = match;
  if (from === "" && to === "") return "all";
  if (from === "") {
    const length = Number(to);
    if (length === 0 || size === 0) return "unsatisfiable";
    return { start: Math.max(0, size - length), end: size - 1 };
  }
  const start = Number(from);
  const end = to === "" ? size - 1 : Math.min(Number(to), size - 1);
  if (start >= size || start > end) return "unsatisfiable";
  return { start, end };
}

/** Whether an `If-None-Match` header names the ETag, strongly or weakly. */
const matches = (header: string | undefined, etag: string) =>
  header === "*" ||
  (header ?? "")
    .split(",")
    .some((tag) => tag.trim().replace(/^W\//, "") === etag);

/** `attachment` with the name in ASCII and, for the rest, in UTF-8. */
export const attachment = (name: string) => {
  const ascii = name.replace(/[^\x20-\x7e]|["\\]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
};

export type Served = {
  /** The file on disk. */
  path: string;
  type: string;
  /** The file's SHA-256, its ETag. */
  sha256: string;
  /** The name to save the file under; shown inline when missing. */
  name?: string;
};

/**
 * Sends a file from disk: whole, or the byte range a `Range` header asks for
 * (`If-Range` with an older ETag gets it whole), and 304 for an
 * `If-None-Match` that names its ETag. 404 `not_found` when it is missing.
 */
export async function sendFile(c: Context, file: Served) {
  const size = (await stat(file.path).catch(() => null))?.size;
  if (size === undefined) {
    throw new ApiError(404, "not_found", "The file is missing");
  }
  const etag = `"${file.sha256}"`;
  // The address stays when the file changes, so ask each time with the ETag.
  const cacheControl = "private, no-cache";
  const headers: Record<string, string> = {
    "accept-ranges": "bytes",
    "content-type": file.type,
    "cache-control": cacheControl,
    etag,
    ...(file.name && { "content-disposition": attachment(file.name) }),
  };
  if (matches(c.req.header("if-none-match"), etag)) {
    return c.body(null, 304, { etag, "cache-control": cacheControl });
  }
  const ifRange = c.req.header("if-range");
  const range = byteRange(
    ifRange === undefined || ifRange === etag
      ? c.req.header("range")
      : undefined,
    size,
  );
  if (range === "unsatisfiable") {
    return c.body(null, 416, { "content-range": `bytes */${size}` });
  }
  const bounds = range === "all" ? undefined : range;
  const stream = createReadStream(file.path, bounds);
  await new Promise<void>((resolve, reject) => {
    stream.once("open", () => resolve());
    stream.once("error", () =>
      reject(new ApiError(404, "not_found", "The file is missing")),
    );
  });
  const body = Readable.toWeb(stream) as ReadableStream;
  if (!bounds) {
    return c.body(body, 200, { ...headers, "content-length": String(size) });
  }
  return c.body(body, 206, {
    ...headers,
    "content-length": String(bounds.end - bounds.start + 1),
    "content-range": `bytes ${bounds.start}-${bounds.end}/${size}`,
  });
}
