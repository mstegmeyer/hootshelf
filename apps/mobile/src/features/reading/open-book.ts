import { openBook as openBookIn } from "../shell/chosen-book.ts";

/** Opens the book in the Reading tab: in its pane, or its own stack. */
export const openBook = (id: string) => openBookIn("/reading", id);
