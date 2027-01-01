import { router } from "expo-router";
import { isPaneShown, openBook, rootPath } from "../shell/chosen-book.ts";

/**
 * Opens a book from a page above the Journal. The page stays below it, so that
 * Back leads to the same place in its list; but beside the Journal the book
 * shows in the pane, which the page covers.
 */
export function openFromPage(id: string) {
  if (isPaneShown()) router.back();
  openBook(rootPath.journal, id);
}
