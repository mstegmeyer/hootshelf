import { linkOptions } from "@tanstack/react-router";

// Nobody has a page of their own yet. Until then these lead to the pages that
// show the most about them.

/** Where the name of somebody who borrows our books, or lends us theirs, leads. */
export const personPage = (_contactId: string) => linkOptions({ to: "/loans" });

/** Where the name of somebody in the household leads. */
export const memberPage = (_userId: string, isYou: boolean) =>
  linkOptions({ to: isYou ? "/reading" : "/household" });

/** Where the books that somebody in the household wishes for are. */
export const memberWishes = (_userId: string) =>
  linkOptions({ to: "/household", search: { view: "wishlists" } });
