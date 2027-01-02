import { daysBetween, fromIsoDate, latestListened } from "@hootshelf/core";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { useFormat } from "../../lib/format";
import { BookCover } from "../books/book-cover";
import { useIsCleared } from "../reading/clear-status";
import { JournalSection } from "./journal-section";
import type { Journal } from "./queries";

type Read = Journal["statistics"]["listened"][number];

const shownAtFirst = 6;

/** The audiobooks of a year with the time listened to each, the latest first. */
export function ListenedSection({
  listened,
  year,
  title,
  isSelf,
  namesListener,
}: {
  listened: Read[];
  year: number;
  title: string;
  isSelf: boolean;
  namesListener: boolean;
}) {
  const { t } = useTranslation("journal");
  const format = useFormat();
  const isCleared = useIsCleared();
  const [all, setAll] = useState(false);
  const reads = latestListened(listened).filter(
    ({ readingId }) => !isCleared({ id: readingId, status: "read" }),
  );
  if (reads.length === 0) return null;

  return (
    <JournalSection title={title}>
      <ul className="grid gap-x-6 gap-y-4 md:grid-cols-2">
        {(all ? reads : reads.slice(0, shownAtFirst)).map((read) => (
          <ListenedRow
            key={read.readingId}
            read={read}
            year={year}
            isSelf={isSelf}
            namesListener={namesListener}
          />
        ))}
      </ul>
      {!all && reads.length > shownAtFirst && (
        <Button
          variant="ghost"
          size="small"
          className="self-start"
          onClick={() => setAll(true)}
        >
          {t("listened.showAll", { value: format.number(reads.length) })}
        </Button>
      )}
    </JournalSection>
  );
}

function ListenedRow({
  read,
  year,
  isSelf,
  namesListener,
}: {
  read: Read;
  year: number;
  isSelf: boolean;
  namesListener: boolean;
}) {
  const { t } = useTranslation(["journal", "books"]);
  const format = useFormat();
  const { book, status, startedOn, endedOn, user } = read;
  const length = format.length(read.time);

  const howFar = () => {
    if (status === "reading") {
      return t(isSelf ? "listened.listening" : "listened.soFar", { length });
    }
    if (!endedOn) return length;
    const days = startedOn && daysBetween(startedOn, endedOn) + 1;
    const month = endedOn.startsWith(`${year}-`)
      ? format.month(new Date(year, Number(endedOn.slice(5, 7)) - 1))
      : format.monthYear(fromIsoDate(endedOn));
    return t(
      status === "abandoned" ? "listened.stopped" : "listened.finished",
      {
        length:
          days && days > 0
            ? t("listened.inDays", { count: days, length })
            : length,
        month,
      },
    );
  };

  return (
    <li>
      <Link
        to="/books/$bookId"
        params={{ bookId: book.id }}
        className="flex items-center gap-3 rounded-lg text-ink no-underline hover:bg-raised"
      >
        <BookCover
          id={book.id}
          title={book.title}
          authors={book.authors}
          imageUrl={book.thumbnailUrl}
          size="small"
          className="h-[108px] w-[72px]"
        />
        <span className="flex min-w-0 flex-col text-sm leading-5">
          <b className="font-semibold">{book.title}</b>
          {book.narrators.length > 0 && (
            <span className="text-ink-muted">
              {t("books:page.readBy")} {format.list(book.narrators)}
            </span>
          )}
          {namesListener && <span className="text-ink-muted">{user.name}</span>}
          <span className="text-ink-muted tabular-nums">{howFar()}</span>
        </span>
      </Link>
    </li>
  );
}
