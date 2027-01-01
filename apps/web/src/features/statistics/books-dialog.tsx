import { useQuery } from "@tanstack/react-query";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { Dialog, DialogContent } from "../../components/ui/dialog";
import { useFormat } from "../../lib/format";
import { useIsCleared } from "../reading/clear-status";
import { BookRow } from "./book-row";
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
  const { t } = useTranslation(["statistics", "common"]);
  const format = useFormat();
  const list = useRef<HTMLDivElement>(null);
  const query = useQuery(barBooksQuery(userId, bar));
  const isCleared = useIsCleared();
  const items = (query.data ?? []).filter(
    ({ readingId }) =>
      !readingId || !isCleared({ id: readingId, status: "read" }),
  );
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
          ) : query.data && items.length === 0 ? (
            <p className="text-ink-muted text-sm">{t("finished.empty")}</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {items.map((item) => (
                <li key={item.readingId ?? `${item.user.id} ${item.book.id}`}>
                  <BookRow
                    item={item}
                    namesReader={userId === undefined}
                    showsFormat={bar.kind !== "format"}
                    amount={
                      item.amount === undefined
                        ? undefined
                        : amountText(item.amount)
                    }
                    onOpen={onClose}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
