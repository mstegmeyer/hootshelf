import type { LibraryItem } from "../../data/library.ts";

/** The text keys of a grid card's format badges, in the order shown. */
export type FormatBadge = "format.ebook" | "format.audiobook";

/** What a cover says about where its book stands: who has it, or how far you are. */
export type CoverMark =
  | { kind: "lent"; name: string; late: boolean }
  | { kind: "reading"; percent: number };

/** The mark on a book's cover; `late` has the books due back before today. */
export function coverMark(
  item: Pick<LibraryItem, "id" | "availability" | "lentTo" | "reading">,
  late: ReadonlySet<string>,
): CoverMark | null {
  if (item.availability === "lent" && item.lentTo !== null) {
    return { kind: "lent", name: item.lentTo, late: late.has(item.id) };
  }
  if (item.reading?.status === "reading" && item.reading.progress !== null) {
    return { kind: "reading", percent: item.reading.progress };
  }
  return null;
}

type Translate = {
  (key: "lentTo", values: { name: string }): string;
  (key: "readingProgress", values: { progress: number }): string;
  (key: "late" | "youReadThis" | FormatBadge): string;
};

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
 * What VoiceOver and TalkBack read for a grid card: title, authors, its mark,
 * whether you read it, and its formats, as the card shows them.
 */
export function gridBookLabel(
  item: Pick<
    LibraryItem,
    "title" | "authors" | "reading" | "ebook" | "audiobook"
  >,
  mark: CoverMark | null,
  t: Translate,
): string {
  return [
    item.title,
    item.authors.join(", "),
    mark?.kind === "lent" && t("lentTo", { name: mark.name }),
    mark?.kind === "lent" && mark.late && t("late"),
    mark?.kind === "reading" &&
      t("readingProgress", { progress: mark.percent }),
    item.reading?.status === "read" && t("youReadThis"),
    ...formatBadges(item).map((key) => t(key)),
  ]
    .filter(Boolean)
    .join(", ");
}
