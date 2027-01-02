import { router } from "expo-router";
import type { YouTab } from "./tabs.ts";

/** Opens the settings behind your picture: the only way in. */
export const openYou = (tab: YouTab = "you") =>
  // Not `push`, which a second tap would make open another one on top.
  router.navigate({ pathname: "/you", params: { tab } });

/** From a sheet that chooses a genre, which closes first. */
export function editGenres() {
  router.back();
  openYou("genres");
}

/** Opens the list of what needs a look. */
export const openActivity = () => router.navigate("/you/activity");
