import { fold } from "@hootshelf/core";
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
import { countRows, type Db, type DbOrTx } from "../../db/client.ts";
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

function loadLocations(db: DbOrTx) {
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
export function locationWithDescendants(db: DbOrTx, id: string) {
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

function nextPosition(db: DbOrTx, parentId: string | null) {
  const row = db
    .select({ last: max(location.position) })
    .from(location)
    .where(childrenOf(parentId))
    .get();
  return (row?.last ?? -1) + 1;
}

/**
 * A name is free under a parent when no other location there has it, ignoring
 * case and accents. The same name under another parent is fine.
 */
function assertNameFree(
  db: DbOrTx,
  parentId: string | null,
  name: string,
  except: string[] = [],
) {
  const folded = fold(name);
  const taken = db
    .select({ id: location.id, name: location.name })
    .from(location)
    .where(childrenOf(parentId))
    .all()
    .some((row) => !except.includes(row.id) && fold(row.name) === folded);
  if (taken) {
    throw new ApiError(
      409,
      "location_exists",
      "A location with this name exists in the same place",
    );
  }
}

function assertExists(db: DbOrTx, id: string) {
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
  assertNameFree(db, parentId, input.name);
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
  const parentChanges =
    input.parentId !== undefined && input.parentId !== current.parentId;
  if (input.name !== undefined) changes.name = input.name;
  if (parentChanges && input.parentId !== undefined) {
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
  if (changes.name !== undefined || parentChanges) {
    assertNameFree(
      db,
      parentChanges ? (input.parentId ?? null) : current.parentId,
      changes.name ?? current.name,
      [id],
    );
  }
  if (Object.keys(changes).length > 0) {
    db.update(location).set(changes).where(eq(location.id, id)).run();
  }
  return getNode(db, id);
}

/**
 * Where a location's contents go: another location, or `null` for nowhere
 * (copies unplaced, locations at the top level).
 */
export type ContentsTarget = string | null;

/**
 * Moves the copies standing in a location to `to`, lent ones too (their
 * location is where they go back to). With `locations`, the locations directly
 * inside it move there as well. `to` must exist and lie outside the location.
 * Returns the number of copies moved.
 */
export function moveContents(
  db: Db,
  id: string,
  to: ContentsTarget,
  options: { locations?: boolean } = {},
) {
  return db.transaction((tx) => moveContentsIn(tx, id, to, options));
}

function moveContentsIn(
  tx: DbOrTx,
  id: string,
  to: ContentsTarget,
  { locations = false }: { locations?: boolean },
) {
  assertExists(tx, id);
  if (to !== null) {
    assertExists(tx, to);
    if (locationWithDescendants(tx, id).includes(to)) {
      throw new ApiError(
        409,
        "location_cycle",
        "The contents cannot move into the location itself or a location inside it",
      );
    }
  }
  const moved = tx
    .update(copy)
    .set({ locationId: to })
    .where(eq(copy.locationId, id))
    .run().changes;
  if (locations) {
    const children = tx
      .select({ id: location.id, name: location.name })
      .from(location)
      .where(childrenOf(id))
      .orderBy(asc(location.position), asc(location.name))
      .all();
    // The location itself goes away, so its own name does not count.
    for (const child of children) assertNameFree(tx, to, child.name, [id]);
    const first = nextPosition(tx, to);
    children.forEach((child, i) => {
      tx.update(location)
        .set({ parentId: to, position: first + i })
        .where(eq(location.id, child.id))
        .run();
    });
  }
  return moved;
}

/**
 * Deletes a location. Without `moveContentsTo` it must be empty; with it, its
 * copies and the locations inside it move there first.
 */
export function deleteLocation(
  db: Db,
  id: string,
  moveContentsTo?: ContentsTarget,
) {
  db.transaction((tx) => {
    assertExists(tx, id);
    if (moveContentsTo !== undefined) {
      moveContentsIn(tx, id, moveContentsTo, { locations: true });
    }
    const notEmpty = (message: string) =>
      new ApiError(409, "location_not_empty", message);
    if (countRows(tx, location, childrenOf(id))) {
      throw notEmpty("The location still contains other locations");
    }
    if (countRows(tx, copy, eq(copy.locationId, id))) {
      throw notEmpty("The location still holds copies");
    }
    tx.delete(location).where(eq(location.id, id)).run();
  });
}

/** Number of top-level locations, the places of the household. */
export function countPlaces(db: Db) {
  return countRows(db, location, childrenOf(null));
}
