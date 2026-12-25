/** A cover as the picker lists it; `key` is what gets selected. */
export type CoverOption<Item> =
  | { key: "current"; kind: "current" }
  | { key: string; kind: "own" }
  | { key: string; kind: "found"; item: Item };

/**
 * The picker's two groups. Your edition starts with the cover the book has
 * now and the picture just taken; `currentUrl`, the address that cover came
 * from, is not listed a second time, and neither is a cover whose image failed.
 */
export function coverOptions<
  Item extends { url: string; sameEdition: boolean },
>({
  items,
  hasCurrent,
  currentUrl,
  own,
  failed,
}: {
  items: Item[];
  hasCurrent: boolean;
  currentUrl: string | null;
  /** The file address of an image taken or picked on the phone. */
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
  const yours: CoverOption<Item>[] = [];
  if (hasCurrent) yours.push({ key: "current", kind: "current" });
  if (own) yours.push({ key: own, kind: "own" });
  return { yours: [...yours, ...listed(true)], others: listed(false) };
}
