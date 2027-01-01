import type { TFunction } from "i18next";
import { type Kind, listenedAmount } from "./year";

export type Amounts = {
  byKind: Record<Kind, number>;
  pages: number;
  /** Milliseconds listened. */
  time: number;
};

/**
 * What somebody read and listened to, in one sentence; empty for nothing. Each
 * part that can be missing has sentences of its own, since the words around it
 * change with it in most languages.
 */
export function deedsText({
  t,
  number,
  list,
  who,
  amounts: { byKind, pages, time },
}: {
  t: TFunction<"journal">;
  number: (value: number) => string;
  list: (items: string[]) => string;
  /** One of `lede.you`, `lede.member` and `lede.household`. */
  who: string;
  amounts: Amounts;
}): string {
  const { print, ebook, audiobook, unknown } = byKind;
  const amount = (
    key: `lede.${
      | "print"
      | "ebook"
      | "unknown"
      | "others"
      | "audiobook"
      | "pages"
      | "hours"
      | "minutes"}`,
    count: number,
  ) => t(key, { count, value: number(count) });

  const kinds = [
    ...(print > 0 ? [amount("lede.print", print)] : []),
    ...(ebook > 0 ? [amount("lede.ebook", ebook)] : []),
    ...(unknown > 0
      ? [amount(print + ebook > 0 ? "lede.others" : "lede.unknown", unknown)]
      : []),
  ];
  const inPages = pages > 0 ? amount("lede.pages", pages) : undefined;
  // Pages of books that are not finished are all there is to say.
  const books = kinds.length > 0 ? list(kinds) : inPages;
  const listened = listenedAmount(time);
  const inTime = listened && amount(`lede.${listened.unit}`, listened.value);
  const audiobooks =
    audiobook > 0
      ? amount("lede.audiobook", audiobook)
      : inTime && t("lede.someAudiobooks");

  const said = { who, books, pages: inPages, audiobooks, time: inTime };
  if (!books) {
    if (!audiobooks) return "";
    return t(inTime ? "lede.heardTime" : "lede.heard", said);
  }
  const withPages = kinds.length > 0 && inPages;
  if (!audiobooks) return t(withPages ? "lede.readPages" : "lede.read", said);
  if (withPages) {
    return t(inTime ? "lede.readPagesHeardTime" : "lede.readPagesHeard", said);
  }
  return t(inTime ? "lede.readHeardTime" : "lede.readHeard", said);
}
