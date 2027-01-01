import { formatPath } from "@hootshelf/core";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn";
import { BookCover } from "../books/book-cover";
import type { NextBook } from "./queries";

/** Up to four books to read next; a press chooses one, a second takes it back. */
export function NextBooks({
  books,
  chosen,
  onChoose,
}: {
  books: NextBook[];
  chosen: string | null;
  onChoose: (bookId: string | null) => void;
}) {
  const { t } = useTranslation(["finish", "library", "reading"]);
  const where = (book: NextBook) => {
    const shelf = formatPath(book.locationPath.slice(-1));
    if (shelf) return t("onPlace", { place: shelf });
    if (book.ebook) return t("library:format.ebook");
    if (book.audiobook) return t("library:format.audiobook");
    return book.borrowed ? t("reading:want.borrowed") : t("atHome");
  };
  return (
    <div className="flex flex-col gap-2">
      <h3 className="font-semibold text-sm">{t("next")}</h3>
      <ul className="grid grid-cols-4 gap-2">
        {books.map((book) => (
          <li key={book.bookId} className="min-w-0">
            <button
              type="button"
              aria-pressed={chosen === book.bookId}
              onClick={() =>
                onChoose(chosen === book.bookId ? null : book.bookId)
              }
              className="flex w-full cursor-pointer flex-col gap-1.5 rounded-xl p-1.5 text-center aria-pressed:bg-white/14 aria-pressed:ring-2 aria-pressed:ring-white"
            >
              <BookCover
                id={book.bookId}
                title={book.title}
                authors={book.authors}
                imageUrl={book.thumbnailUrl}
                size="grid"
                className="w-full"
              />
              <span className={cn("line-clamp-2 text-[13px] leading-4")}>
                {book.title}
              </span>
              <span className="truncate text-ink-muted text-xs">
                {where(book)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
