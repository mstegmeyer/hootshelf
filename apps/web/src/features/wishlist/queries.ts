import { queryOptions } from "@tanstack/react-query";
import { api, unwrap } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";
import type { ReadingItem } from "../reading/queries";
import { myMarks, newMarkId, rememberMark } from "./my-marks";

const marksHeader = () => ({ "x-wish-marks": myMarks().join(",") });

export const sharedWishlistQuery = (token: string) =>
  queryOptions({
    queryKey: queryKeys.sharedWishlist.list(token),
    queryFn: () =>
      unwrap(
        api.wishlist[":token"].$get({
          param: { token },
          header: marksHeader(),
        }),
      ),
    // Somebody else may take a book at any time. And an answer kept from a
    // visit signed out must not show its wisher what is taken.
    staleTime: 0,
    gcTime: 0,
  });

const fetchWishlistLink = () => unwrap(api.reading["wishlist-link"].$get());

export const wishlistLinkQuery = queryOptions({
  queryKey: queryKeys.reading.wishlistLink(),
  queryFn: fetchWishlistLink,
});

export const createWishlistLink = () =>
  unwrap(api.reading["wishlist-link"].$post());

/** The link there is, which another device may have made, or else a new one. */
export async function openWishlistLink() {
  const { token } = await fetchWishlistLink();
  return token ? { token } : createWishlistLink();
}

export const removeWishlistLink = (init: RequestInit) =>
  unwrap(api.reading["wishlist-link"].$delete({}, { init }));

export const allowWishlistLinks = (enabled: boolean) =>
  unwrap(api.reading["wishlist-link"].setting.$put({ json: { enabled } }));

/** Every wish of one's own, for the list as text and as others see it. */
export const wishlistBooksQuery = queryOptions({
  queryKey: queryKeys.reading.wishlistBooks(),
  queryFn: async () => {
    const wishes: ReadingItem[] = [];
    let cursor: string | undefined;
    do {
      const page = await unwrap(
        api.reading.want.$get({
          query: { reach: "wishlist", cursor, limit: "50" },
        }),
      );
      wishes.push(...page.items);
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    return wishes;
  },
});

export const householdWishlistsQuery = queryOptions({
  queryKey: queryKeys.reading.householdWishlists(),
  queryFn: () => unwrap(api.reading.household.wishlists.$get()),
  staleTime: 0,
});

export type MarkAction = "take" | "free" | "undo";

/** Changes the mark of a book, from the public page or from the household. */
export type ChangeMark = (action: MarkAction) => Promise<unknown>;

const undo = (action: MarkAction) =>
  action === "undo" ? { undo: "true" as const } : {};

export function changeSharedMark(token: string, id: string): ChangeMark {
  const mark = api.wishlist[":token"].books[":id"].mark;
  const param = { token, id };
  return (action) => {
    if (action !== "take") {
      return unwrap(
        mark.$delete({ param, query: undo(action), header: marksHeader() }),
      );
    }
    const markId = newMarkId();
    // Before asking, so that it is one's own even when the answer gets lost.
    rememberMark(markId);
    return unwrap(mark.$put({ param, json: { markId } }));
  };
}

export function changeHouseholdMark(id: string): ChangeMark {
  const mark = api.reading.wishes[":id"].mark;
  const param = { id };
  return (action) =>
    action === "take"
      ? unwrap(mark.$put({ param, json: { markId: newMarkId() } }))
      : unwrap(mark.$delete({ param, query: undo(action) }));
}
