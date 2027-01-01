import { isPageOfTab, tabOfPath } from "../shell/chosen-book.ts";

/**
 * Whether "Add a borrowed book" still holds: until a book was added since it
 * arrived with `since` added by then, or another tab is chosen. A sheet over
 * Find, such as the card, leaves it.
 */
export const stillBorrowing = (
  since: number,
  added: number,
  pathname: string,
) =>
  added <= since && (!isPageOfTab(pathname) || tabOfPath(pathname) === "find");
