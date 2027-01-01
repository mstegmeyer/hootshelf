import { router } from "expo-router";
import { bookHref } from "../books/book-href.ts";
import {
  chooseBook,
  isPaneShown,
  openBook as openBookIn,
  rootPath,
} from "../shell/chosen-book.ts";

/** Opens the book in the Reading tab: in its pane, or its own stack. */
export const openBook = (id: string) => openBookIn(rootPath.reading, id);

/** The same from a message, which may be pressed in any tab. */
export function goToBook(id: string) {
  if (isPaneShown()) {
    chooseBook("reading", id);
    router.navigate("/reading");
  } else {
    // Not a second time if the page is still open there.
    router.navigate(bookHref(rootPath.reading, id));
  }
}
