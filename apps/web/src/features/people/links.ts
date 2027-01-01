import { linkOptions } from "@tanstack/react-router";

/** Opens the add dialog of the Library for a book someone lent us. */
export const addBorrowed = linkOptions({
  to: "/library",
  search: { add: true, own: "borrowed" },
});

// Nobody has a page of their own yet. Until then these lead to the pages that
// show the most about them.

/** Where the name of somebody who borrows our books, or lends us theirs, leads. */
export const personPage = (_contactId: string) => linkOptions({ to: "/loans" });

/** Where the name of somebody in the household leads. */
export const memberPage = (_userId: string, isYou: boolean) =>
  linkOptions({ to: isYou ? "/reading" : "/household" });

/** Where the books that somebody in the household wishes for are. */
export const memberWishes = (_userId: string, isYou: boolean) =>
  isYou
    ? linkOptions({ to: "/reading" })
    : linkOptions({ to: "/household", search: { view: "wishlists" } });
