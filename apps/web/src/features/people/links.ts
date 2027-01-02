import { linkOptions } from "@tanstack/react-router";

/** Opens the add dialog of the Library for a book someone lent us. */
export const addBorrowed = linkOptions({
  to: "/library",
  search: { add: true, own: "borrowed" },
});

/** Where the name of somebody who borrows our books, or lends us theirs, leads. */
export const personPage = (contactId: string) =>
  linkOptions({ to: "/people/$contactId", params: { contactId } });

/** Where the name of somebody in the household leads, oneself included. */
export const memberPage = (userId: string) =>
  linkOptions({ to: "/people/home/$userId", params: { userId } });

/** Where the books that somebody in the household wishes for are. */
export const memberWishes = (userId: string) =>
  linkOptions({
    to: "/people/home/$userId",
    params: { userId },
    hash: "wishes",
  });

/** Every loan that came back. */
export const returnedLoans = linkOptions({ to: "/people/returned" });
