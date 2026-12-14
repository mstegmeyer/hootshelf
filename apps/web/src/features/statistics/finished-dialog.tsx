import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { Dialog, DialogContent } from "../../components/ui/dialog";
import { useFormat } from "../../lib/format";
import { BookCover } from "../books/book-cover";
import { finishedQuery } from "./queries";

/**
 * The books behind one month of the books chart: of one user, or of the
 * household when `userId` is missing, where each entry names its reader.
 * Shown while mounted; `month` is 1 to 12.
 */
export function FinishedDialog({
  userId,
  year,
  month,
  onClose,
}: {
  userId: string | undefined;
  year: number;
  month: number;
  onClose: () => void;
}) {
  const { t } = useTranslation(["statistics", "common"]);
  const format = useFormat();
  const list = useRef<HTMLDivElement>(null);
  const query = useQuery(finishedQuery(userId, year, month));
  const monthName = format.monthYear(new Date(year, month - 1));

  return (
    <Dialog open onOpenChange={(open) => open || onClose()}>
      <DialogContent
        title={t("finished.title", { month: monthName })}
        closeLabel={t("common:form.cancel")}
        layout="sheet"
        initialFocus={list}
      >
        {/* Opens with the list in focus, the first book a Tab away. */}
        <div ref={list} tabIndex={-1} className="outline-none">
          {query.isError ? (
            <QueryError
              error={query.error}
              onRetry={() => void query.refetch()}
            />
          ) : query.data?.length === 0 ? (
            <p className="text-ink-muted text-sm">
              {t("finished.none", { month: monthName })}
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {query.data?.map((item) => (
                <li key={item.readingId}>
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
                    <span className="flex min-w-0 flex-col">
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
