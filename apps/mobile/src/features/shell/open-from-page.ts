import { router } from "expo-router";
import {
  type BookTab,
  isPaneShown,
  openBook,
  rootPath,
} from "./chosen-book.ts";

/**
 * Opens a book from a page above a tab's list. The page stays below it, so that
 * Back leads to the same place on it; but beside the list the book shows in the
 * pane, which the page covers.
 */
export function openFromPage(tab: BookTab, id: string) {
  if (isPaneShown()) router.back();
  openBook(rootPath[tab], id);
}
