import {
  asc,
  countDistinct,
  eq,
  inArray,
  isNotNull,
  isNull,
  max,
} from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import { countRows, type Db } from "../../db/client.ts";
import { copy, location } from "../../db/schema.ts";

type LocationRow = typeof location.$inferSelect;

export type LocationNode = {
  id: string;
  parentId: string | null;
  name: string;
  /** Names from the top-level location down to this one. */
  path: string[];
  /** Distinct books with a copy here or in any location inside. */
  bookCount: number;
};

const notFound = () => new ApiError(404, "not_found", "Location not found");

function loadLocations(db: Db) {
  return db
    .select()
    .from(location)
    .orderBy(asc(location.position), asc(location.name))
    .all();
}

/** Full paths of every location, keyed by id. */
export function locationPaths(db: Db) {
  return pathsOf(loadLocations(db));
}

function pathsOf(rows: LocationRow[]) {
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
export function locationWithDescendants(db: Db, id: string) {
  const rows = loadLocations(db);
  const ids = [id];
  for (let i = 0; i < ids.length; i++) {
    for (const row of rows) if (row.parentId === ids[i]) ids.push(row.id);
  }
  return ids;
}

/** Every location in depth-first order, parents before their children. */
export function listLocations(db: Db): LocationNode[] {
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

  const nodes: LocationNode[] = [];
  const visit = (parentId: string | null) => {
    for (const row of rows) {
      if (row.parentId !== parentId) continue;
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

function pathOfRow(db: Db, row: LocationRow) {
  const names = [row.name];
  let parentId = row.parentId;
  while (parentId) {
    const parent = db
      .select({ name: location.name, parentId: location.parentId })
      .from(location)
      .where(eq(location.id, parentId))
      .get();
    if (!parent) break;
    names.unshift(parent.name);
    parentId = parent.parentId;
  }
  return names;
}

function getNode(db: Db, id: string): LocationNode {
  const row = db.select().from(location).where(eq(location.id, id)).get();
  if (!row) throw notFound();
  const ids = locationWithDescendants(db, id);
  const countRow = db
    .select({ count: countDistinct(copy.bookId) })
    .from(copy)
    .where(inArray(copy.locationId, ids))
    .get();
  return {
    id: row.id,
    parentId: row.parentId,
    name: row.name,
    path: pathOfRow(db, row),
    bookCount: countRow?.count ?? 0,
  };
}

const childrenOf = (parentId: string | null) =>
  parentId ? eq(location.parentId, parentId) : isNull(location.parentId);

function nextPosition(db: Db, parentId: string | null) {
  const row = db
    .select({ last: max(location.position) })
    .from(location)
    .where(childrenOf(parentId))
    .get();
  return (row?.last ?? -1) + 1;
}

function assertExists(db: Db, id: string) {
  const row = db
    .select({ id: location.id })
    .from(location)
    .where(eq(location.id, id))
    .get();
  if (!row) throw notFound();
}

/** A parent named in a request must exist; an unknown one is a bad request. */
function assertParentExists(db: Db, id: string) {
  const row = db
    .select({ id: location.id })
    .from(location)
    .where(eq(location.id, id))
    .get();
  if (!row) throw new ApiError(400, "bad_request", "Unknown parent location");
}

export function createLocation(
  db: Db,
  input: { name: string; parentId?: string | null },
) {
  const parentId = input.parentId ?? null;
  if (parentId) assertParentExists(db, parentId);
  const row = db
    .insert(location)
    .values({
      name: input.name,
      parentId,
      position: nextPosition(db, parentId),
    })
    .returning()
    .get();
  return {
    id: row.id,
    parentId: row.parentId,
    name: row.name,
    path: pathOfRow(db, row),
    bookCount: 0,
  };
}

export function updateLocation(
  db: Db,
  id: string,
  input: { name?: string; parentId?: string | null },
) {
  const current = db.select().from(location).where(eq(location.id, id)).get();
  if (!current) throw notFound();

  const changes: Partial<LocationRow> = {};
  if (input.name !== undefined) changes.name = input.name;
  if (input.parentId !== undefined && input.parentId !== current.parentId) {
    if (input.parentId) {
      assertParentExists(db, input.parentId);
      if (locationWithDescendants(db, id).includes(input.parentId)) {
        throw new ApiError(
          409,
          "location_cycle",
          "A location cannot be moved inside itself",
        );
      }
    }
    changes.parentId = input.parentId;
    changes.position = nextPosition(db, input.parentId);
  }
  if (Object.keys(changes).length > 0) {
    db.update(location).set(changes).where(eq(location.id, id)).run();
  }
  return getNode(db, id);
}

export function deleteLocation(db: Db, id: string) {
  assertExists(db, id);
  const notEmpty = (message: string) =>
    new ApiError(409, "location_not_empty", message);
  if (countRows(db, location, childrenOf(id))) {
    throw notEmpty("The location still contains other locations");
  }
  if (countRows(db, copy, eq(copy.locationId, id))) {
    throw notEmpty("The location still holds copies");
  }
  db.delete(location).where(eq(location.id, id)).run();
}

/** Number of top-level locations, the places of the household. */
export function countPlaces(db: Db) {
  return countRows(db, location, childrenOf(null));
}
