import { router } from "expo-router";

/** Opens the book page inside the Reading tab's own stack. */
export const openBook = (id: string) =>
  router.push({ pathname: "/reading/books/[id]", params: { id } });
