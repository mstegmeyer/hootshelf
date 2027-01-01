// The Library as shelves: what `libraryShelves` answers, put where it stands.

import { isOverdue } from "@hootshelf/core";
import { groupBy } from "@hootshelf/queries";
import { and, eq, isNull } from "drizzle-orm";
import { libraryShelves } from "./library.ts";
import { loadLocations } from "./locations.ts";
import { copy, type LocalDb, shelfCheck } from "./schema.ts";

export type SpineBook = {
  id: string;
  title: string;
  authors: string[];
  pageCount: number | null;
  /** In milliseconds. */
  duration: number | null;
  ebook: boolean;
  audiobook: boolean;
  thumbnailUrl: string | null;
};

export type ShelfCopy = {
  copyId: string;
  book: SpineBook;
  lent: { to: string; late: boolean } | null;
};

export type Shelf = {
  locationId: string;
  name: string;
  /** The names from below the room down to the place, none for the room itself. */
  path: string[];
  /** What is in the room, but in no place inside it. */
  loose: boolean;
  /** Whether there are places inside it. */
  hasPlaces: boolean;
  copies: ShelfCopy[];
};

export type Room = {
  locationId: string;
  name: string;
  /** Whether there are places inside it, also when none of them is shown. */
  hasPlaces: boolean;
  shelves: Shelf[];
};

export type Shelves = {
  rooms: Room[];
  withoutPlace: ShelfCopy[];
  /** The books that are only files. */
  onDevices: SpineBook[];
  /** The place that holds the rooms, null while the top places are the rooms. */
  homeId: string | null;
};

/**
 * The only place on top is the home, whose places are the rooms, once one of
 * them has places of its own. Until then it is a room with its shelves, so that
 * the next room stands beside it.
 */
export function homeOf<T extends { id: string; parentId: string | null }>(
  places: readonly T[],
): T | undefined {
  const [only, ...others] = places.filter(({ parentId }) => parentId === null);
  if (!only || others.length > 0) return undefined;
  const inIt = new Set(
    places.filter(({ parentId }) => parentId === only.id).map(({ id }) => id),
  );
  return places.some(({ parentId }) => inIt.has(parentId ?? ""))
    ? only
    : undefined;
}

/**
 * Every copy of the household where it stands, by author and then title. What is
 * in the home but in no room comes last, as a room of its own. That one is also
 * there while the home is being checked, to go on with the check.
 *
 * With a search there are only the books it finds, and the shelves that have
 * one. Without it an empty place is there too, to put books into.
 */
export function listShelves(
  db: LocalDb,
  userId: string,
  today: string,
  {
    q = "",
    going = new Set(),
  }: {
    q?: string;
    /** The ids of the books, copies, files and places that are about to go. */
    going?: ReadonlySet<string>;
  } = {},
): Shelves {
  const searching = q.trim() !== "";
  const answer = libraryShelves(db, userId, { q, sort: "author" });
  const staying = <T extends { id: string }>(rows: T[]) =>
    rows.filter(({ id }) => !going.has(id));
  const copiesOf = groupBy(staying(answer.copies), ({ bookId }) => bookId);
  const filesOf = groupBy(staying(answer.files), ({ bookId }) => bookId);

  const places = staying(loadLocations(db));
  const standing = new Map(places.map(({ id }) => [id, [] as ShelfCopy[]]));
  const withoutPlace: ShelfCopy[] = [];
  const onDevices: SpineBook[] = [];
  for (const row of staying(answer.books)) {
    const files = filesOf.get(row.id) ?? [];
    const copies = copiesOf.get(row.id) ?? [];
    const book: SpineBook = {
      id: row.id,
      title: row.title,
      authors: row.authors,
      pageCount: row.pageCount,
      duration: row.duration,
      ebook: files.some(({ format }) => format !== "audio"),
      audiobook: files.some(({ format }) => format === "audio"),
      thumbnailUrl: row.thumbnailUrl,
    };
    if (copies.length === 0 && files.length > 0) onDevices.push(book);
    for (const { id, locationId, lent } of copies) {
      (standing.get(locationId ?? "") ?? withoutPlace).push({
        copyId: id,
        book,
        lent: lent && {
          to: lent.name,
          late: isOverdue({ dueOn: lent.dueOn, endedOn: null }, today),
        },
      });
    }
  }

  type Place = (typeof places)[number];
  const placesIn = groupBy(places, (place) => place.parentId ?? "");
  const shelfAt = ({ id, name }: Place, path: string[]): Shelf => ({
    locationId: id,
    name,
    path,
    loose: path.length === 0,
    hasPlaces: placesIn.has(id),
    copies: standing.get(id) ?? [],
  });
  const shelvesIn = (id: string, way: string[]): Shelf[] =>
    (placesIn.get(id) ?? []).flatMap((place) => {
      const path = [...way, place.name];
      return [shelfAt(place, path), ...shelvesIn(place.id, path)];
    });
  const roomAt = (place: Place, shelves: Shelf[]): Room => {
    const loose = shelfAt(place, []);
    return {
      locationId: place.id,
      name: place.name,
      hasPlaces: placesIn.has(place.id),
      shelves: loose.copies.length > 0 ? [...shelves, loose] : shelves,
    };
  };

  const top = placesIn.get("") ?? [];
  const home = homeOf(places);
  const roomsAtHome = home && placesIn.get(home.id);
  const rooms = (roomsAtHome ?? top).map((place) =>
    roomAt(place, shelvesIn(place.id, [])),
  );
  if (home) {
    const inNoRoom = roomAt(home, []);
    if (inNoRoom.shelves.length > 0 || isBeingChecked(db, home.id)) {
      rooms.push(inNoRoom);
    }
  }

  return {
    rooms: searching
      ? rooms
          .map((room) => ({
            ...room,
            shelves: room.shelves.filter(({ copies }) => copies.length > 0),
          }))
          .filter(({ shelves }) => shelves.length > 0)
      : rooms,
    withoutPlace,
    onDevices,
    homeId: home?.id ?? null,
  };
}

const isBeingChecked = (db: LocalDb, locationId: string) =>
  db
    .select({ locationId: shelfCheck.locationId })
    .from(shelfCheck)
    .where(eq(shelfCheck.locationId, locationId))
    .get() !== undefined;

/** Whether a copy is at this very place (none for null), and not moved on or gone. */
export const standsAt = (
  db: LocalDb,
  copyId: string,
  locationId: string | null,
) =>
  db
    .select({ id: copy.id })
    .from(copy)
    .where(
      and(
        eq(copy.id, copyId),
        locationId === null
          ? isNull(copy.locationId)
          : eq(copy.locationId, locationId),
      ),
    )
    .get() !== undefined;

/** The copies standing at this very place, lent ones too. */
export const copiesAt = (db: LocalDb, locationId: string) =>
  db
    .select({ id: copy.id })
    .from(copy)
    .where(eq(copy.locationId, locationId))
    .all()
    .map(({ id }) => id);

type Moved = { copyId: string; from: string | null; to: string | null };

/**
 * The moves that undo `moved`. Not what somebody has put elsewhere in the
 * meantime, and not to a place that is gone, which `gone` says.
 */
export function takenBack(db: LocalDb, moved: Moved[]) {
  const places = new Set(loadLocations(db).map(({ id }) => id));
  const there = moved.filter(({ copyId, to }) => standsAt(db, copyId, to));
  const back = there
    .filter(({ from }) => from === null || places.has(from))
    .map(({ copyId, from, to }) => ({ copyId, from: to, to: from }));
  return { back, gone: back.length < there.length };
}
