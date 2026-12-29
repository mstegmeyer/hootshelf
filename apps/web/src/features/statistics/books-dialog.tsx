import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { Dialog, DialogContent } from "../../components/ui/dialog";
import { useFormat } from "../../lib/format";
import { BookCover } from "../books/book-cover";
import { FormatIcon } from "../books/format-icon";
import { type Bar, barBooksQuery } from "./queries";

/**
 * The books behind one bar of a chart: of one user, or of the household when
 * `userId` is missing, where each entry names its reader. Shown while mounted.
 */
export function BooksDialog({
  userId,
  bar,
  onClose,
}: {
  userId: string | undefined;
  bar: Bar;
  onClose: () => void;
}) {
  const { t } = useTranslation(["statistics", "common", "library"]);
  const format = useFormat();
  const list = useRef<HTMLDivElement>(null);
  const query = useQuery(barBooksQuery(userId, bar));
  const monthName = (year: number, month: number) =>
    format.monthYear(new Date(year, month - 1));
  const title = () => {
    switch (bar.kind) {
      case "finished":
        return bar.month === undefined
          ? t("finished.inYear", { year: bar.year })
          : t("finished.title", { month: monthName(bar.year, bar.month) });
      case "genre":
        return t("finished.inGenre", { genre: bar.genre, year: bar.year });
      case "format":
        return t("finished.inFormat", { format: bar.name, year: bar.year });
      case "undated":
        return t("finished.undated");
      case "pages":
        return t("read.pagesTitle", { month: monthName(bar.year, bar.month) });
      case "time":
        return t("read.timeTitle", { month: monthName(bar.year, bar.month) });
    }
  };
  const amountText = (amount: number) =>
    bar.kind === "time"
      ? format.length(amount)
      : t("read.pages", { count: amount, value: format.number(amount) });

  return (
    <Dialog open onOpenChange={(open) => open || onClose()}>
      <DialogContent title={title()} layout="sheet" initialFocus={list}>
        {/* Opens with the list in focus, the first book a Tab away. */}
        <div ref={list} tabIndex={-1} className="outline-none">
          {query.isError ? (
            <QueryError
              error={query.error}
              onRetry={() => void query.refetch()}
            />
          ) : query.data?.length === 0 ? (
            <p className="text-ink-muted text-sm">{t("finished.empty")}</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {query.data?.map((item) => (
                <li key={item.readingId ?? `${item.user.id} ${item.book.id}`}>
                  <Link
                    to="/books/$bookId"
                    params={{ bookId: item.book.id }}
                    onClick={onClose}
                    className="flex min-w-0 items-center gap-3 rounded-lg text-ink no-underline hover:text-ink [&:hover_.title]:underline"
                  >
                    <BookCover
                      id={item.book.id}
                      title={item.book.title}
                      authors={item.book.authors}
                      imageUrl={item.book.thumbnailUrl}
                      size="spine"
                      className="h-12 w-8"
                    />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="title truncate font-semibold text-sm leading-5">
                        {item.book.title}
                      </span>
                      {item.book.authors.length > 0 && (
                        <span className="truncate text-ink-muted text-[13px] leading-[18px]">
                          {item.book.authors.join(", ")}
                        </span>
                      )}
                      {userId === undefined && (
                        <span className="truncate text-ink-muted text-xs leading-[18px]">
                          {t("finished.readBy", { name: item.user.name })}
                        </span>
                      )}
                    </span>
                    {item.amount !== undefined && (
                      <span className="shrink-0 font-semibold text-[13px] tabular-nums leading-[18px]">
                        {amountText(item.amount)}
                      </span>
                    )}
                    {bar.kind !== "format" && (
                      // As wide without an icon, so that the columns line up.
                      <span className="flex w-5 shrink-0 justify-end">
                        {item.format && (
                          <FormatIcon
                            format={item.format}
                            label={t(`library:format.${item.format}`)}
                            size={19}
                            strokeWidth={1.8}
                            className="text-ink-muted"
                          />
                        )}
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
