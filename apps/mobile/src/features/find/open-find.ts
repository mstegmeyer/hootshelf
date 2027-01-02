import { router } from "expo-router";

/** The one way to find a book and to add one, `q` already typed. */
export const openFind = (params?: { q?: string }) =>
  // Not `push`, which a second tap would make open another one on top.
  router.navigate({ pathname: "/find", params });
