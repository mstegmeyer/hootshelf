import { homeOf, placesOutside } from "@hootshelf/core";
import type { InferResponseType } from "hono/client";
import type { api } from "../../lib/api";
import type { HeldKey } from "../../lib/held";
import { type Removable, removableItem } from "../books/removal";
import type { LocationNode } from "../locations/queries";
import { isNarrowed, type LibraryFilters } from "./search";

export type ShelvesAnswer = InferResponseType<
  typeof api.books.shelves.$get,
  200
>;

export type ShelfBook = ShelvesAnswer["books"][number];

export type ShelfSpine = {
  /** The copy, or the book and its kind of file. */
  key: string;
  copyId: string | null;
  book: ShelfBook;
  /** Null for a printed copy. */
  kind: "ebook" | "audiobook" | null;
  lent: ShelvesAnswer["copies"][number]["lent"];
};

export type Shelf = {
  kind: "shelf" | "heading" | "loose" | "unplaced" | "files";
  /** Null for what has no place and for the files. */
  place: LocationNode | null;
  /** The names down to the place, without the home's. */
  path: string[];
  /** Of a heading, the spines of all places inside it. */
  count: number;
  spines: ShelfSpine[];
};

/** Without what is about to be removed. */
export function withoutHeld(
  { books, copies, files }: ShelvesAnswer,
  has: (key: HeldKey) => boolean,
): ShelvesAnswer {
  const staying = books.filter(({ id }) => !has(`book:${id}`));
  const ids = new Set(staying.map(({ id }) => id));
  return {
    books: staying,
    copies: copies.filter((c) => ids.has(c.bookId) && !has(`copy:${c.id}`)),
    files: files.filter((f) => ids.has(f.bookId) && !has(`file:${f.id}`)),
  };
}

export const movedCopy = <T extends ShelvesAnswer>(
  answer: T,
  copyId: string,
  locationId: string | null,
): T => ({
  ...answer,
  copies: answer.copies.map((c) =>
    c.id === copyId ? { ...c, locationId } : c,
  ),
});

function byBook<T extends { bookId: string }>(rows: T[]) {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const of = map.get(row.bookId);
    if (of) of.push(row);
    else map.set(row.bookId, [row]);
  }
  return map;
}

const kindOf = ({ format }: ShelvesAnswer["files"][number]) =>
  format === "audio" ? "audiobook" : "ebook";

/** The books as removing them needs to know them. */
export function shelfBooks({
  books,
  copies,
  files,
}: ShelvesAnswer): Removable[] {
  const copiesOf = byBook(copies);
  const filesOf = byBook(files);
  return books.map(({ id, title }) => {
    const own = filesOf.get(id) ?? [];
    return removableItem({
      id,
      title,
      copyIds: (copiesOf.get(id) ?? []).map((c) => c.id),
      files: own.map(({ id, createdAt }) => ({ id, createdAt })),
      ebook: own.some((f) => kindOf(f) === "ebook"),
      audiobook: own.some((f) => kindOf(f) === "audiobook"),
    });
  });
}

/** Whether a filter for a place leaves the shelf of this one on the page. */
export function showsPlace(
  locations: LocationNode[],
  location: string | undefined,
  placeId: string | null,
) {
  if (!location) return true;
  if (placeId === null || location === "none") {
    return placeId === null && location === "none";
  }
  return !placesOutside(locations, location).some(({ id }) => id === placeId);
}

/**
 * Where everything stands, in the order of the tree. The rooms are as on the
 * phone: a room with places has a line of its own, and what is in it but in no
 * place inside stands last. Places without books are there while nothing is
 * filtered, to put books into.
 */
export function shelvesOf(
  answer: ShelvesAnswer,
  locations: LocationNode[],
  filters: LibraryFilters,
): Shelf[] {
  const { format, location } = filters;
  const onlyFiles = format === "ebook" || format === "audiobook";
  const copiesOf = byBook(answer.copies);
  const filesOf = byBook(answer.files);
  const known = new Set(locations.map(({ id }) => id));
  const standing = new Map<string | null, ShelfSpine[]>();
  const files: ShelfSpine[] = [];
  const add = (at: string | null, spine: ShelfSpine) => {
    const there = standing.get(at);
    if (there) there.push(spine);
    else standing.set(at, [spine]);
  };

  for (const book of answer.books) {
    const copies = copiesOf.get(book.id) ?? [];
    if (!onlyFiles) {
      for (const { id, locationId, lent } of copies) {
        add(locationId && known.has(locationId) ? locationId : null, {
          key: id,
          copyId: id,
          book,
          kind: null,
          lent,
        });
      }
    }
    if (location || format === "print" || (!onlyFiles && copies.length > 0)) {
      continue;
    }
    const kinds = new Set((filesOf.get(book.id) ?? []).map(kindOf));
    for (const kind of [...kinds].sort()) {
      if (onlyFiles && kind !== format) continue;
      files.push({
        key: `${book.id}:${kind}`,
        copyId: null,
        book,
        kind,
        lent: null,
      });
    }
  }

  const home = homeOf(locations);
  const placesIn = (id: string | null) =>
    locations.filter(({ parentId }) => parentId === id);
  const outside = new Set(
    location
      ? placesOutside(locations, location).map(({ id }) => id)
      : undefined,
  );
  const asked = (id: string) => location !== "none" && !outside.has(id);
  const narrowed = isNarrowed(filters);
  const shelves: Shelf[] = [];
  const shelfAt = (kind: Shelf["kind"], place: LocationNode): Shelf => {
    const spines = asked(place.id) ? (standing.get(place.id) ?? []) : [];
    return {
      kind,
      place,
      path: place.path.slice(home ? 1 : 0),
      count: spines.length,
      spines,
    };
  };
  const push = (shelf: Shelf) => {
    const isShown = shelf.place
      ? asked(shelf.place.id) && (shelf.count > 0 || !narrowed)
      : shelf.count > 0;
    if (isShown) shelves.push(shelf);
  };

  /** Returns how many spines stand in the place and inside it. */
  const walk = (place: LocationNode, isRoom: boolean): number => {
    const inside = placesIn(place.id);
    const own = shelfAt("shelf", place);
    if (inside.length === 0) {
      push(own);
      return own.count;
    }
    const isHeading = isRoom || own.count === 0;
    const line: Shelf = isHeading
      ? { ...own, kind: "heading", spines: [] }
      : own;
    const at = shelves.length;
    const within = inside.reduce((sum, child) => sum + walk(child, false), 0);
    if (isHeading) line.count = own.count + within;
    // A heading over nothing has no place here, unless books are to go there.
    const isShown =
      line.count > 0 || (!narrowed && asked(place.id)) || shelves.length > at;
    if (isShown) shelves.splice(at, 0, line);
    if (isRoom && own.count > 0) push({ ...own, kind: "loose" });
    return own.count + within;
  };

  for (const place of placesIn(home?.id ?? null)) walk(place, true);
  if (home && asked(home.id)) {
    const loose = { ...shelfAt("loose", home), path: [] };
    if (loose.count > 0) shelves.push(loose);
  }
  const unplaced =
    !location || location === "none" ? (standing.get(null) ?? []) : [];
  const alone = (kind: "unplaced" | "files", spines: ShelfSpine[]) =>
    push({ kind, place: null, path: [], count: spines.length, spines });
  alone("unplaced", unplaced);
  alone("files", files);
  return shelves;
}
