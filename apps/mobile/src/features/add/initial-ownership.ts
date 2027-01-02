import { rememberedLocation } from "../books/add-book-flow.ts";
import type { Ownership } from "../books/ownership.tsx";

/** Where a card starts: as its address says, else at the last place. */
export const initialOwnership = (
  own?: string,
  locationId?: string,
): Ownership => ({
  kind: own === "borrowed" ? "borrowed" : "library",
  locationId: locationId ?? rememberedLocation(),
  format: null,
  person: null,
});
