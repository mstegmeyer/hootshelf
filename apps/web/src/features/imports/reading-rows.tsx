import { firstLine, fromIsoDate } from "@hootshelf/core";
import { Star } from "lucide-react";
import { type ReactNode, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { useFormat } from "../../lib/format";
import { BookCover } from "../books/book-cover";
import type { RowAction } from "./reading-choices";
import type { ReadingImportRow } from "./reading-queries";

const part = 50;

/** A long list is drawn in parts, so that it stays quick. */
export function Paged<T>({
  items,
  children,
}: {
  items: readonly T[];
  children: (item: T) => ReactNode;
}) {
  const { t } = useTranslation("imports");
  const [shown, setShown] = useState(part);
  return (
    <>
      {items.slice(0, shown).map(children)}
      {items.length > shown && (
        <li className="border-border border-t px-4 py-2">
          <Button
            variant="ghost"
            size="small"
            onClick={(event) => {
              const row = event.currentTarget.closest("li");
              const last = row?.previousElementSibling;
              flushSync(() => setShown(shown + part));
              if (row?.isConnected) return;
              // The button went with the last part: on to its first row.
              const first = last?.nextElementSibling as HTMLElement | null;
              first?.setAttribute("tabindex", "-1");
              first?.focus();
            }}
          >
            {t("readingHistory.showMore")}
          </Button>
        </li>
      )}
    </>
  );
}

export const titleOf = (row: ReadingImportRow) =>
  row.candidate?.title || row.title;

/** What a row brings into the history: status, days and stars. */
export function ReadLine({ row }: { row: ReadingImportRow }) {
  const { t } = useTranslation("imports");
  const format = useFormat();
  const days = [row.startedOn, row.endedOn]
    .flatMap((day) => (day ? format.date(fromIsoDate(day)) : []))
    .join(" – ");
  return (
    <span className="flex flex-wrap items-center gap-x-2 text-[13px] text-ink-muted leading-[18px]">
      <span>{t(`readingHistory.statuses.${row.status}`)}</span>
      {days && <span>{days}</span>}
      {row.rating ? (
        <span className="inline-flex items-center gap-1">
          <Star aria-hidden size={12} className="fill-current text-accent" />
          {row.rating}
        </span>
      ) : null}
    </span>
  );
}

function Book({
  row,
  children,
}: {
  row: ReadingImportRow;
  children: ReactNode;
}) {
  const format = useFormat();
  const authors = row.candidate?.authors.length
    ? row.candidate.authors
    : row.authors;
  return (
    <>
      <BookCover
        id={row.match?.bookId ?? `row-${row.index}`}
        title={titleOf(row)}
        authors={authors}
        imageUrl={
          row.match?.thumbnailUrl ?? row.candidate?.coverPreviewUrl ?? null
        }
        size="small"
        className="shrink-0"
      />
      <div className="min-w-0 flex-1 basis-48">
        <p className="break-words font-semibold text-sm">{titleOf(row)}</p>
        {authors.length > 0 && (
          <p className="truncate text-[13px] text-ink-muted leading-[18px]">
            {format.list(authors)}
          </p>
        )}
        {children}
      </div>
    </>
  );
}

const rowClass =
  "flex flex-wrap items-center gap-x-4 gap-y-2 border-border border-t px-4 py-3 first:border-t-0";

export function ReadyReadRow({
  row,
  answer,
  isAsking,
  onAction,
}: {
  row: ReadingImportRow;
  answer: RowAction | undefined;
  /** Whether the catalogues are being asked. */
  isAsking: boolean;
  /** "back" takes "leave it out" back. */
  onAction: (action: RowAction | "back") => void;
}) {
  const { t } = useTranslation("imports");
  const format = useFormat();
  const isLeftOut = answer === "skip";
  const isNew = answer === "new";
  // A title alone can be the wrong book, so it is named and can be refused.
  const byTitle = row.match?.reason === "title_author" ? row.match : null;
  const note = row.note ? firstLine(row.note) : "";
  const found = isNew
    ? t("itsNew")
    : row.match
      ? [
          t("readingHistory.inLibrary"),
          byTitle?.title,
          byTitle && format.list(byTitle.authors),
        ]
          .filter(Boolean)
          .join(" · ")
      : row.lookupState === "found"
        ? t("readingHistory.found")
        : row.lookupState === "pending" && isAsking
          ? t("readingHistory.lookup.looking")
          : null;
  return (
    <li data-row={row.index} aria-label={titleOf(row)} className={rowClass}>
      <Book row={row}>
        <ReadLine row={row} />
        {note && (
          <p className="line-clamp-1 text-[13px] text-ink-muted italic leading-[18px]">
            “{note}”
          </p>
        )}
        <p className="text-[13px] leading-[18px]">
          {isLeftOut ? t("leftOut") : found}
        </p>
      </Book>
      <div className="ml-auto flex flex-wrap justify-end gap-1">
        {byTitle && !isLeftOut && (
          <Button
            data-answer="new"
            variant="ghost"
            size="small"
            aria-label={`${t(isNew ? "addToIt" : "itsNew")}: ${titleOf(row)}`}
            onClick={() => onAction(isNew ? "match" : "new")}
          >
            {t(isNew ? "addToIt" : "itsNew")}
          </Button>
        )}
        <Button
          data-answer="out"
          variant="ghost"
          size="small"
          aria-label={`${t(isLeftOut ? "putBack" : "leaveOut")}: ${titleOf(row)}`}
          onClick={() => onAction(isLeftOut ? "back" : "skip")}
        >
          {t(isLeftOut ? "putBack" : "leaveOut")}
        </Button>
      </div>
    </li>
  );
}

/** A row that only says what there is to know. */
export function NotedRow({
  row,
  children,
}: {
  row: ReadingImportRow;
  children: ReactNode;
}) {
  return (
    <li aria-label={titleOf(row)} className={rowClass}>
      <Book row={row}>{children}</Book>
    </li>
  );
}
