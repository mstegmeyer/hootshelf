/** A cover as the picker lists it; `key` is what gets selected. */
export type CoverOption<Item> =
  | { key: "current"; kind: "current" }
  | { key: string; kind: "own" }
  | { key: string; kind: "found"; item: Item };

/**
 * The covers to try: the one the book has, then those of your edition, then
 * others. Your own picture stands apart, at the end. `currentUrl`, the address
 * the first cover came from, is not listed a second time, and neither is a
 * cover whose image failed.
 */
export function coverOptions<
  Item extends { url: string; sameEdition: boolean },
>({
  items,
  currentUrl,
  own,
  failed,
}: {
  items: Item[];
  currentUrl: string | null;
  /** The file address of an image taken or picked on the device. */
  own: string | null;
  failed: string[];
}) {
  const found = items.filter(
    (item) => item.url !== currentUrl && !failed.includes(item.url),
  );
  const listed = (sameEdition: boolean): CoverOption<Item>[] =>
    found
      .filter((item) => item.sameEdition === sameEdition)
      .map((item) => ({ key: item.url, kind: "found", item }));
  // Also without a cover: the first place takes a tried one off again.
  const yours: CoverOption<Item>[] = [{ key: "current", kind: "current" }];
  const ownOption: CoverOption<Item> | null = own
    ? { key: own, kind: "own" }
    : null;
  return {
    yours: [...yours, ...listed(true)],
    others: listed(false),
    own: ownOption,
  };
}
