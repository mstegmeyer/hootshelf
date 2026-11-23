import { asc } from "drizzle-orm";
import { type LocalDb, location } from "./schema.ts";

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
