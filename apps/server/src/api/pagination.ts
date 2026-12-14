import { z } from "@hono/zod-openapi";
import { ApiError } from "./errors.ts";

export const PaginationQuery = z.object({
  cursor: z.string().optional().openapi({
    description: "Opaque cursor from the previous page's `nextCursor`.",
  }),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

/** A page of a list: its items, the next page's cursor and how many the whole list has. */
export const page = <T extends z.ZodType>(item: T) =>
  z.object({
    items: z.array(item),
    nextCursor: z.string().nullable(),
    total: z.number().int().openapi({
      description: "How many items the whole list has, on every page",
    }),
  });

export type CursorValue = string | number | null;
export type CursorKey = CursorValue[];
export type CursorPart = "string" | "number" | "string?";

type DecodedPart<P extends CursorPart> = P extends "string"
  ? string
  : P extends "number"
    ? number
    : string | null;

type DecodedCursor<S extends readonly CursorPart[]> = {
  [K in keyof S]: DecodedPart<S[K]>;
};

function matchesPart(value: unknown, part: CursorPart): boolean {
  if (part === "string") return typeof value === "string";
  if (part === "number") {
    return typeof value === "number" && Number.isFinite(value);
  }
  return value === null || typeof value === "string";
}

export function decodeCursor<const S extends readonly CursorPart[]>(
  cursor: string,
  shape: S,
): DecodedCursor<S> {
  try {
    const key: unknown = JSON.parse(
      Buffer.from(cursor, "base64url").toString(),
    );
    if (
      Array.isArray(key) &&
      key.length === shape.length &&
      shape.every((part, i) => matchesPart(key[i], part))
    ) {
      return key as DecodedCursor<S>;
    }
  } catch {}
  throw new ApiError(400, "bad_request", "Invalid cursor");
}

/**
 * Turns rows fetched with `limit + 1` into a page. `keyOf` returns the sort
 * key of a row, which becomes the cursor for the next page.
 */
export function toPage<T>(
  rows: T[],
  limit: number,
  keyOf: (row: T) => CursorKey,
) {
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  const nextCursor =
    rows.length > limit && last
      ? Buffer.from(JSON.stringify(keyOf(last))).toString("base64url")
      : null;
  return { items, nextCursor };
}
