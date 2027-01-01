import Storage from "expo-sqlite/kv-store";
import { useSyncExternalStore } from "react";
import { onSessionReset } from "../session/session.ts";

// How the Library is shown, kept on this phone from one start to the next.

export type LibraryView = "covers" | "shelves";

const viewKey = "library.view";
const foldedKey = "library.foldedRooms";

const storedView = (): LibraryView =>
  Storage.getItemSync(viewKey) === "shelves" ? "shelves" : "covers";

const storedFolded = (): ReadonlySet<string> =>
  new Set(JSON.parse(Storage.getItemSync(foldedKey) ?? "[]") as string[]);

let view = storedView();
let folded = storedFolded();
const listeners = new Set<() => void>();

const tell = () => {
  for (const listener of listeners) listener();
};

export function subscribeLibraryView(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const libraryView = () => view;

export const useLibraryView = () =>
  useSyncExternalStore(subscribeLibraryView, libraryView);

function show(next: LibraryView) {
  if (next === view) return;
  view = next;
  tell();
}

/** The person's own choice, which the phone remembers. */
export function setLibraryView(next: LibraryView) {
  Storage.setItemSync(viewKey, next);
  show(next);
}

/** For what leads to the covers of some books: the choice stays as it was. */
export const showCovers = () => show("covers");

let askedShelf: string | null = null;

/** For what leads to one shelf: Shelves shows and scrolls there. */
export function showShelfAt(locationId: string) {
  askedShelf = locationId;
  show("shelves");
  tell();
}

export const useAskedShelf = () =>
  useSyncExternalStore(subscribeLibraryView, () => askedShelf);

export function shelfShown() {
  askedShelf = null;
  tell();
}

/** The ids of the rooms on Shelves that show only their heading. */
export const foldedRooms = () => folded;

export const useFoldedRooms = () =>
  useSyncExternalStore(subscribeLibraryView, foldedRooms);

export function toggleRoom(locationId: string) {
  const next = new Set(folded);
  if (!next.delete(locationId)) next.add(locationId);
  folded = next;
  Storage.setItemSync(foldedKey, JSON.stringify([...next]));
  tell();
}

// The rooms are those of the household that is about to be emptied.
onSessionReset(() => {
  view = "covers";
  folded = new Set();
  askedShelf = null;
  Storage.removeItemSync(viewKey);
  Storage.removeItemSync(foldedKey);
  tell();
});
