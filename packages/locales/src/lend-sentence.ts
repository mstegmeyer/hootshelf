import type { LendNote } from "@hootshelf/core";
import type { TFunction } from "i18next";

/** How an app writes the numbers, lengths and names in the sentence. */
type Format = {
  number: (value: number) => string;
  length: (ms: number) => string;
  list: (items: string[]) => string;
};

/** Says who is reading or wants the book, shown before it is lent. */
export function lendSentence(
  note: LendNote,
  t: TFunction<"loans">,
  format: Format,
): string {
  const sentences: string[] = [];
  if (note.mine) {
    const { page, time } = note.mine;
    sentences.push(
      page !== null
        ? t("lend.household.youReadingPage", { page: format.number(page) })
        : time !== null
          ? t("lend.household.youReadingTime", { time: format.length(time) })
          : t("lend.household.youReading"),
    );
  }
  if (note.reading.length > 0) {
    sentences.push(
      t("lend.household.reading", {
        names: format.list(note.reading),
        count: note.reading.length,
      }),
    );
  }
  if (note.wanting.length > 0) {
    sentences.push(
      t("lend.household.wants", {
        names: format.list(note.wanting),
        count: note.wanting.length,
      }),
    );
  }
  return sentences.join(" ");
}
