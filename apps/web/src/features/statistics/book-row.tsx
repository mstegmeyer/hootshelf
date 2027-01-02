import { fromIsoDate } from "@hootshelf/core";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useFormat } from "../../lib/format";
import { BookCover } from "../books/book-cover";
import { FormatIcon } from "../books/format-icon";
import { Stars } from "../reading/review";
import type { BarBook } from "./queries";

/** A book that was read: which, by whom where that is not clear, and how. */
export function BookRow({
  item: { user, book, format, rating, endedOn },
  namesReader,
  showsFormat = true,
  amount,
  onOpen,
}: {
  item: BarBook;
  namesReader: boolean;
  showsFormat?: boolean;
  amount?: ReactNode;
  onOpen?: () => void;
}) {
  const { t } = useTranslation(["statistics", "library"]);
  const { dayMonth } = useFormat();
  return (
    <Link
      to="/books/$bookId"
      params={{ bookId: book.id }}
      onClick={onOpen}
      className="flex min-w-0 items-center gap-3 rounded-lg text-ink no-underline hover:text-ink [&:hover_.title]:underline"
    >
      <BookCover
        id={book.id}
        title={book.title}
        authors={book.authors}
        imageUrl={book.thumbnailUrl}
        size="spine"
        className="h-12 w-8"
      />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="title truncate font-semibold text-sm leading-5">
          {book.title}
        </span>
        {book.authors.length > 0 && (
          <span className="truncate text-ink-muted text-[13px] leading-[18px]">
            {book.authors.join(", ")}
          </span>
        )}
        {namesReader && (
          <span className="truncate text-ink-muted text-xs leading-[18px]">
            {t("finished.readBy", { name: user.name })}
          </span>
        )}
      </span>
      {(endedOn || rating) && (
        <span className="flex shrink-0 flex-col items-end gap-0.5 text-ink-muted text-[13px] leading-[18px]">
          {endedOn && dayMonth(fromIsoDate(endedOn))}
          {rating && <Stars rating={rating} size={13} />}
        </span>
      )}
      {amount && (
        <span className="shrink-0 font-semibold text-[13px] tabular-nums leading-[18px]">
          {amount}
        </span>
      )}
      {showsFormat && (
        // As wide without an icon, so that the columns line up.
        <span className="flex w-5 shrink-0 justify-end">
          {format && (
            <FormatIcon
              format={format}
              label={t(`library:format.${format}`)}
              size={19}
              strokeWidth={1.8}
              className="text-ink-muted"
            />
          )}
        </span>
      )}
    </Link>
  );
}
