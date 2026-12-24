/**
 * Whether only the list as text can be shared: the last sync said so, or the
 * server just refused a phone that did not know yet.
 */
export const linksAreOff = (
  allowed: boolean,
  ...refusals: (string | undefined)[]
) => !allowed || refusals.includes("wishlist_links_off");
