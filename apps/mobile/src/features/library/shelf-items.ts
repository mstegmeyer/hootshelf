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
  | {
      type: "stand";
      key: string;
      stand: StandKey;
      count: number;
      open: boolean;
    }
  | { type: "withoutPlace"; key: string; copies: ShelfCopy[] }
  | { type: "onDevices"; key: string; books: SpineBook[] };

/**
 * The rows of the Library's shelves: each room with what stands in it, then
 * what has no place and what is only a file. A room without a book gets an
 * empty shelf, to put books into, and one that is being checked itself a row
 * to go on with its check.
 */
export function shelfItems(
  { rooms, withoutPlace, onDevices }: Shelves,
  folded: ReadonlySet<string>,
  /** The places with an open check. */
  checked: readonly string[],
): ShelfItem[] {
  const items: ShelfItem[] = rooms.flatMap((room): ShelfItem[] => {
    const { locationId, name, shelves } = room;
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
      ? [...shelves, { locationId, name, path: [], loose: true, copies: [] }]
      : shelves;
    return [
      heading,
      ...shown.map((shelf) => ({
        type: "shelf" as const,
        key: `shelf ${shelf.locationId}`,
        room,
        shelf,
      })),
    ];
  });

  const addStand = (stand: StandKey, count: number, content: ShelfItem) => {
    if (count === 0) return;
    const open = !folded.has(stand);
    items.push({ type: "stand", key: `room ${stand}`, stand, count, open });
    if (open) items.push(content);
  };
  addStand("withoutPlace", withoutPlace.length, {
    type: "withoutPlace",
    key: "withoutPlace",
    copies: withoutPlace,
  });
  addStand("onDevices", onDevices.length, {
    type: "onDevices",
    key: "onDevices",
    books: onDevices,
  });
  return items;
}

/**
 * Whether the row of what lies about in a room stands for the whole room: the
 * check that is open there counts the books on its shelves too.
 */
export const standsForRoom = (
  room: Room,
  shelf: Shelf,
  check: { inside: boolean } | undefined,
) => shelf.loose && room.hasPlaces && check?.inside === true;
