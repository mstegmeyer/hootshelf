import type {
  Room,
  Shelf,
  ShelfCopy,
  Shelves,
  SpineBook,
} from "../../data/shelves.ts";

/** The headings below the rooms, which fold as a room does. */
export type StandKey = "withoutPlace" | "onDevices";

export type ShelfItem =
  | { type: "room"; key: string; room: Room; open: boolean }
  | { type: "shelf"; key: string; room: Room; shelf: Shelf }
  | { type: "addShelf"; key: string; room: Room }
  | { type: "addRoom"; key: string }
  | { type: "stand"; key: string; stand: StandKey; open: boolean }
  | { type: "withoutPlace"; key: string; copies: ShelfCopy[] }
  | { type: "onDevices"; key: string; books: SpineBook[] };

/**
 * The rows of the Library's shelves: each room with what stands in it, then
 * what has no place and what is only a file. A room without a book gets an
 * empty shelf, to put books into, and one that is being checked itself a row
 * to go on with its check.
 */
export function shelfItems(
  {
    rooms,
    withoutPlace,
    onDevices,
    homeId,
  }: Omit<Shelves, "homeId"> & { homeId?: Shelves["homeId"] },
  folded: ReadonlySet<string>,
  /** The places with an open check. */
  checked: readonly string[],
  /** With the fields that add places, not while searching. */
  adding = false,
): ShelfItem[] {
  const items: ShelfItem[] = rooms.flatMap((room): ShelfItem[] => {
    const { locationId, name, hasPlaces, shelves } = room;
    const open = !folded.has(locationId);
    const heading = {
      type: "room" as const,
      key: `room ${locationId}`,
      room,
      open,
    };
    if (!open) return [heading];
    const needsLoose =
      shelves.length === 0 ||
      (checked.includes(locationId) && !shelves.some(({ loose }) => loose));
    const shown = needsLoose
      ? [
          ...shelves,
          { locationId, name, path: [], loose: true, hasPlaces, copies: [] },
        ]
      : shelves;
    return [
      heading,
      ...shown.map((shelf) => ({
        type: "shelf" as const,
        key: `shelf ${shelf.locationId}`,
        room,
        shelf,
      })),
      // What is added in the home is a room, which the last field does.
      ...(adding && locationId !== homeId
        ? [{ type: "addShelf" as const, key: `add ${locationId}`, room }]
        : []),
    ];
  });
  if (adding && rooms.length > 0) items.push({ type: "addRoom", key: "add" });

  const addStand = (stand: StandKey, content: ShelfItem) => {
    const open = !folded.has(stand);
    items.push({ type: "stand", key: `room ${stand}`, stand, open });
    if (open) items.push(content);
  };
  if (withoutPlace.length > 0) {
    addStand("withoutPlace", {
      type: "withoutPlace",
      key: "withoutPlace",
      copies: withoutPlace,
    });
  }
  if (onDevices.length > 0) {
    addStand("onDevices", {
      type: "onDevices",
      key: "onDevices",
      books: onDevices,
    });
  }
  return items;
}

/**
 * Whether a row without a book of its own stands for all that is inside the
 * place: the check that is open there counts those books, so "0 books" beside
 * it would be wrong.
 */
export const standsForAllInside = (
  shelf: Shelf,
  check: { inside: boolean } | undefined,
) => shelf.hasPlaces && check?.inside === true && shelf.copies.length === 0;
