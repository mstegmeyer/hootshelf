import { asc, isNotNull } from "drizzle-orm";
import type { InferResponseType } from "hono/client";
import type { createApi } from "./api.ts";
import { copy, type LocalDb, location } from "./schema.ts";

type Api = ReturnType<typeof createApi>;
export type LocationNode = InferResponseType<
  Api["locations"]["$get"],
  200
>["items"][number];

type LocationRow = typeof location.$inferSelect;

export function loadLocations(db: LocalDb) {
  return db
    .select()
    .from(location)
    .orderBy(asc(location.position), asc(location.name))
    .all();
}

/** Full paths of every location, keyed by id. */
export function pathsOf(rows: LocationRow[]) {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const paths = new Map<string, string[]>();
  const pathOf = (row: LocationRow): string[] => {
    const known = paths.get(row.id);
    if (known) return known;
    const parent = row.parentId ? byId.get(row.parentId) : undefined;
    const path = [...(parent ? pathOf(parent) : []), row.name];
    paths.set(row.id, path);
    return path;
  };
  for (const row of rows) pathOf(row);
  return paths;
}

/** The location and every location inside it, at any depth. */
export function withDescendants(rows: LocationRow[], id: string) {
  const ids = [id];
  for (let i = 0; i < ids.length; i++) {
    for (const row of rows) if (row.parentId === ids[i]) ids.push(row.id);
  }
  return ids;
}

/** Every location in depth-first order with the books in it, as `GET /locations`. */
export function listLocations(db: LocalDb): LocationNode[] {
  const rows = loadLocations(db);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const paths = pathsOf(rows);

  const books = new Map<string, Set<string>>();
  const placed = db
    .selectDistinct({ locationId: copy.locationId, bookId: copy.bookId })
    .from(copy)
    .where(isNotNull(copy.locationId))
    .all();
  for (const { locationId, bookId } of placed) {
    for (
      let row = locationId ? byId.get(locationId) : undefined;
      row;
      row = row.parentId ? byId.get(row.parentId) : undefined
    ) {
      const set = books.get(row.id) ?? new Set();
      set.add(bookId);
      books.set(row.id, set);
    }
  }

  const children = new Map<string | null, LocationRow[]>();
  for (const row of rows) {
    const siblings = children.get(row.parentId);
    if (siblings) siblings.push(row);
    else children.set(row.parentId, [row]);
  }
  const nodes: LocationNode[] = [];
  const visit = (parentId: string | null) => {
    for (const row of children.get(parentId) ?? []) {
      nodes.push({
        id: row.id,
        parentId: row.parentId,
        name: row.name,
        path: paths.get(row.id) ?? [row.name],
        bookCount: books.get(row.id)?.size ?? 0,
      });
      visit(row.id);
    }
  };
  visit(null);
  return nodes;
}
