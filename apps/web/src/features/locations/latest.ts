import { latestPlaces } from "@hootshelf/core";

const key = "books.lastLocations";
/** Where the one last place was kept before. */
const oneKey = "books.lastLocation";

/** The places chosen last, newest first. */
export function readLatest(): string[] {
  const stored = localStorage.getItem(key);
  if (stored !== null) return JSON.parse(stored);
  const one = localStorage.getItem(oneKey);
  return one ? [one] : [];
}

export function rememberPlace(locationId: string | null) {
  const next = latestPlaces(readLatest(), locationId || null);
  localStorage.setItem(key, JSON.stringify(next));
  localStorage.removeItem(oneKey);
}
