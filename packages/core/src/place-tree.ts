import { fold } from "./fold.ts";

export type TreePlace = { id: string; parentId: string | null; name: string };

export type PlaceRow<T> = {
  place: T;
  /** How far inside other places it is. */
  depth: number;
  /** Whether it can be opened and closed; never while searching. */
  folds: boolean;
  open: boolean;
  /** Shown only because a place inside it was found. */
  onTheWay: boolean;
};

/** A place's path as both apps show it: "Living room › Shelf A". */
export const formatPath = (path: readonly string[]) => path.join(" › ");

/** The places that the one with this id can move into: not itself or any inside it. */
export function placesOutside<T extends TreePlace>(
  places: readonly T[],
  id: string | undefined,
): T[] {
  const inside = new Set(id === undefined ? [] : [id]);
  // A set also visits what is added while it is walked through.
  for (const parent of inside) {
    for (const { id: child, parentId } of places) {
      if (parentId === parent) inside.add(child);
    }
  }
  return places.filter((place) => !inside.has(place.id));
}

type Tree<T> = { place: T; inside: Tree<T>[] };

/** A place whose parent is not in the list counts as a top one. */
function treeOf<T extends TreePlace>(places: readonly T[]): Tree<T>[] {
  const nodes = new Map(
    places.map((place) => [place.id, { place, inside: [] as Tree<T>[] }]),
  );
  const top: Tree<T>[] = [];
  for (const node of nodes.values()) {
    const { parentId } = node.place;
    const parent = parentId === null ? undefined : nodes.get(parentId);
    (parent?.inside ?? top).push(node);
  }
  return top;
}

/**
 * The rows a picker of places shows: what is inside the open ones, or with a
 * search every place found with all inside it and the way to it.
 */
export function placeRows<T extends TreePlace>(
  places: readonly T[],
  open: ReadonlySet<string>,
  search = "",
): PlaceRow<T>[] {
  const wanted = fold(search.trim());
  const listed = (nodes: Tree<T>[], depth: number): PlaceRow<T>[] =>
    nodes.flatMap(({ place, inside }) => {
      const isOpen = open.has(place.id);
      return [
        {
          place,
          depth,
          folds: inside.length > 0,
          open: isOpen,
          onTheWay: false,
        },
        ...(isOpen ? listed(inside, depth + 1) : []),
      ];
    });
  const found = (
    nodes: Tree<T>[],
    depth: number,
    insideFound: boolean,
  ): PlaceRow<T>[] =>
    nodes.flatMap(({ place, inside }) => {
      const isFound = insideFound || fold(place.name).includes(wanted);
      const rows = found(inside, depth + 1, isFound);
      if (!isFound && rows.length === 0) return [];
      return [
        { place, depth, folds: false, open: true, onTheWay: !isFound },
        ...rows,
      ];
    });
  const top = treeOf(places);
  return wanted === "" ? listed(top, 0) : found(top, 0, false);
}

/**
 * The places open when a picker appears: the way to the chosen one, and a
 * top place that stands alone, such as the only home.
 */
export function openAtFirst(
  places: readonly TreePlace[],
  chosen: string | null | undefined,
): Set<string> {
  const byId = new Map(places.map((place) => [place.id, place]));
  const open = new Set<string>();
  const top = treeOf(places);
  if (top.length === 1 && top[0]) open.add(top[0].place.id);
  let parentId = chosen ? byId.get(chosen)?.parentId : null;
  while (parentId && !open.has(parentId)) {
    open.add(parentId);
    parentId = byId.get(parentId)?.parentId;
  }
  return open;
}
