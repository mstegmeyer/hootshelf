type StorageLike = Pick<Storage, "length" | "key" | "removeItem">;

const userPrefixes = ["player.entry.", "player.looking.", "uploads.upload"];
const userKeys = new Set([
  "books.lastLocation",
  "library.gettingStarted",
  "player.open",
]);

/** Removes browser state belonging to the signed-in user so another member does not see it. */
export function clearUserStorage(storage: StorageLike = localStorage) {
  const toRemove: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (
      key !== null &&
      (userKeys.has(key) ||
        userPrefixes.some((prefix) => key.startsWith(prefix)))
    ) {
      toRemove.push(key);
    }
  }
  for (const key of toRemove) {
    storage.removeItem(key);
  }
}
