import { outsideLinkHref } from "../data/outside-link.ts";

/** Expo Router asks here before it opens a link from outside the app. */
export function redirectSystemPath({
  path,
  initial,
}: {
  path: string;
  initial: boolean;
}) {
  // A refused link leaves the app where it is, or starts it as its icon does.
  return outsideLinkHref(path) ?? (initial ? "/" : null);
}
