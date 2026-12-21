import { maxPages } from "./limits.ts";

/** What stays of typed or pasted text in a number field: its digits. */
export function digitsOnly(value: string): string {
  return value.replace(/\D/g, "");
}

/** The latest publication year a book may have: next year in the client's calendar. */
export function latestPublishedYear(now = new Date()): number {
  return now.getFullYear() + 1;
}

/** Empty pages are allowed; typed pages must be 1 to `maxPages`. */
export function isValidPageCount(value: string): boolean {
  if (value === "") return true;
  const pages = Number(value);
  return Number.isInteger(pages) && pages >= 1 && pages <= maxPages;
}

/** An empty year is allowed; a typed one may not lie beyond next year. */
export function isValidPublishedYear(value: string, now = new Date()): boolean {
  if (value === "") return true;
  const year = Number(value);
  return Number.isInteger(year) && year <= latestPublishedYear(now);
}
