import type { LibraryItem } from "../../data/library.ts";

/** The text keys of a grid card's format badges, in the order shown. */
export type FormatBadge = "format.ebook" | "format.audiobook";

/** The keys a grid card's accessibility label reads, besides title and authors. */
export type GridBookLabelKey = "lentOutFilter" | "youReadThis" | FormatBadge;

/** The formats a grid card shows as badges: the e-book first, then the audiobook. */
export function formatBadges(
  item: Pick<LibraryItem, "ebook" | "audiobook">,
): FormatBadge[] {
  const badges: FormatBadge[] = [];
  if (item.ebook) badges.push("format.ebook");
  if (item.audiobook) badges.push("format.audiobook");
  return badges;
}

/**
 * What VoiceOver and TalkBack read for a grid card: title, authors, whether
 * it is lent out or read, and its formats, as the card shows them.
 */
export function gridBookLabel(
  item: Pick<
    LibraryItem,
    "title" | "authors" | "availability" | "reading" | "ebook" | "audiobook"
  >,
  t: (key: GridBookLabelKey) => string,
): string {
  return [
    item.title,
    item.authors.join(", "),
    item.availability === "lent" && t("lentOutFilter"),
    item.reading?.status === "read" && t("youReadThis"),
    ...formatBadges(item).map((key) => t(key)),
  ]
    .filter(Boolean)
    .join(", ");
}
