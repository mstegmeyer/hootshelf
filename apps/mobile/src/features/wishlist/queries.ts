import { useQuery } from "@tanstack/react-query";
import { callServer } from "../server/call.ts";
import { useServerReachable, useSyncState } from "../sync/refresh.ts";

// Links and marks are never kept on the phone: an old answer would mislead.

export const wishlistLinkKey = ["wishlist-link"];
export const householdWishlistsKey = ["household-wishlists"];

export function useWishlistLink({ enabled = true } = {}) {
  const reachable = useServerReachable();
  const { wishlistSharing, wishlistLinks } = useSyncState();
  return useQuery({
    queryKey: wishlistLinkKey,
    queryFn: () => callServer((api) => api.reading["wishlist-link"].$get()),
    enabled: enabled && reachable && wishlistSharing && wishlistLinks,
    networkMode: "always",
    retry: false,
    gcTime: 0,
  });
}

/** The other members' wishlists with what is taken and what to buy. */
export function useHouseholdWishlistsAnswer() {
  const reachable = useServerReachable();
  return useQuery({
    queryKey: householdWishlistsKey,
    queryFn: () => callServer((api) => api.reading.household.wishlists.$get()),
    enabled: reachable,
    networkMode: "always",
    retry: false,
    gcTime: 0,
  });
}
