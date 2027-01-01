import { type MainAction, mainAction } from "./main-action.ts";

export type HeadButtons = {
  main: MainAction | "back" | "again";
  second: "listen" | "lend" | "moreTime" | null;
};

type Book = {
  copies: readonly { loan: object | null }[];
  files: readonly { format: string }[];
};

/** A book page's two buttons: what `mainAction` says, with "back" and "again" before it. */
export function headButtons(
  book: Book,
  reading: { status: string; time: number | null } | null,
  {
    borrowedFrom = null,
    hasDueDay = false,
    ebookOpens = true,
  }: {
    borrowedFrom?: string | null;
    /** A lent copy has a day to move. */
    hasDueDay?: boolean;
    ebookOpens?: boolean;
  } = {},
): HeadButtons {
  const audio = book.files.some((file) => file.format === "audio");
  const ebook = book.files.some((file) => file.format !== "audio");
  const homeCopy = book.copies.some((copy) => !copy.loan);
  if (book.copies.length > 0 && !homeCopy && book.files.length === 0) {
    return { main: "back", second: hasDueDay ? "moreTime" : null };
  }

  let main: HeadButtons["main"] = mainAction(
    { ...book, borrowedFrom },
    reading,
  );
  if (reading?.status === "read") main = "again";
  else if (main === "read" && ebook && !ebookOpens) {
    main = reading?.status === "reading" ? "log" : "start";
  }
  if (audio && main !== "listen") return { main, second: "listen" };
  return { main, second: homeCopy ? "lend" : null };
}
