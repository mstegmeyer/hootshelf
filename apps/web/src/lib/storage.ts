import { demoLanguageKey } from "../i18n/language";

type StorageLike = Pick<Storage, "length" | "key" | "removeItem">;

/** Keys starting with one of these belong to the signed-in user and leave with them. */
export const userPrefixes = {
  readerEntry: "reader.entry.",
  playerEntry: "player.entry.",
  playerLooking: "player.looking.",
  lastPage: "reader.lastPage.",
  upload: "uploads.upload",
};
const userKeys = new Set([
  demoLanguageKey,
  "books.lastLocation",
  "books.lastLocations",
  "library.gettingStarted",
  "player.open",
  "player.settings",
  "player.chosen",
  "player.sleepMinutes",
  "today.book",
]);

/** Removes browser state belonging to the signed-in user so another member does not see it. */
export function clearUserStorage(storage: StorageLike = localStorage) {
  const toRemove: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (
      key !== null &&
      (userKeys.has(key) ||
        Object.values(userPrefixes).some((prefix) => key.startsWith(prefix)))
    ) {
      toRemove.push(key);
    }
  }
  for (const key of toRemove) {
    storage.removeItem(key);
  }
}
