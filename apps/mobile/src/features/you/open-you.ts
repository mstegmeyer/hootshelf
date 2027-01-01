import { router } from "expo-router";
import type { YouTab } from "./tabs.ts";

/** Opens the settings behind your picture: the only way in. */
export const openYou = (tab: YouTab = "you") =>
  // Not `push`, which a second tap would make open another one on top.
  router.navigate({ pathname: "/you", params: { tab } });
