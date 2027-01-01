import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { Button } from "../../components/ui/button";
import { useFormat } from "../../lib/format";
import { useHeld } from "../../lib/held";
import { sessionQuery } from "../../lib/session";
import { BookCover } from "../books/book-cover";
import { heldBook } from "../books/removal";
import { libraryQuery } from "../library/queries";
import { Avatar } from "../people/avatar";
import {
  ActivityFeed,
  ActivityHeadline,
  eventDate,
  useActivity,
} from "../reading/household-page";
import { householdCurrentQuery } from "../reading/queries";
import { membersQuery } from "../statistics/queries";

/** Whether there is somebody besides oneself. */
const useHousehold = () => (useQuery(membersQuery).data?.length ?? 0) > 1;

function Section({
  id,
  title,
  aside,
  children,
}: {
  id: string;
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={id} className="font-serif text-section">
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

function BookLink({
  book,
  children,
}: {
  book: { id: string; title: string };
  children: ReactNode;
}) {
  return (
    <Link
      to="/books/$bookId"
      params={{ bookId: book.id }}
      className="block min-w-0 text-ink no-underline hover:text-ink"
    >
      {children}
      <b className="line-clamp-2 font-semibold leading-snug [overflow-wrap:anywhere]">
        {book.title}
      </b>
    </Link>
  );
}

/** What the others are reading. */
export function ReadingAtHome() {
  const { t } = useTranslation("today");
  const hasHousehold = useHousehold();
  const { data: session } = useQuery(sessionQuery);
  const household = useQuery({
    ...householdCurrentQuery,
    enabled: hasHousehold,
  });
  const { has } = useHeld();
  if (!hasHousehold) return null;
  const readers = new Map(
    (household.data?.items ?? [])
      .filter(
        ({ user, book }) =>
          user.id !== session?.user.id && !has(heldBook(book.id)),
      )
      .reverse()
      .map((item) => [item.user.id, item]),
  );
  if (household.data && readers.size === 0) return null;

  return (
    <Section
      id="today-home"
      title={t("home.title")}
      aside={
        <Link to="/people" className="font-semibold text-sm no-underline">
          {t("home.everyone")}
        </Link>
      }
    >
      {household.isLoadingError && (
        <QueryError
          error={household.error}
          onRetry={() => void household.refetch()}
        />
      )}
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(116px,1fr))] items-start gap-x-5 gap-y-6">
        {[...readers.values()].map(({ user, book }) => (
          <li key={user.id} className="min-w-0">
            <BookLink book={book}>
              <span className="relative mb-5 block">
                <BookCover
                  id={book.id}
                  title={book.title}
                  authors={book.authors}
                  imageUrl={book.thumbnailUrl}
                  size="grid"
                  className="w-full"
                />
                <Avatar
                  id={user.id}
                  name={user.name}
                  className="-bottom-4 absolute left-2 size-[38px] text-base ring-3 ring-surface"
                />
              </span>
              <span className="block text-ink-muted text-sm">{user.name}</span>
            </BookLink>
          </li>
        ))}
      </ul>
    </Section>
  );
}

const newest = 9;

export function NewOnShelves() {
  const { t } = useTranslation("today");
  const library = useInfiniteQuery(libraryQuery({}));
  const { has } = useHeld();
  const books = (library.data?.pages[0]?.items ?? [])
    .filter((book) => !has(heldBook(book.id)))
    .slice(0, newest);
  if (library.data && books.length === 0) return null;
  return (
    <Section id="today-new" title={t("newBooks")}>
      {library.isLoadingError && (
        <QueryError
          error={library.error}
          onRetry={() => void library.refetch()}
        />
      )}
      <ul className="-m-1 grid auto-cols-[132px] grid-flow-col items-start gap-5 overflow-x-auto p-1 [scrollbar-width:none]">
        {books.map((book) => (
          <li key={book.id} className="min-w-0">
            <BookLink book={book}>
              <BookCover
                id={book.id}
                title={book.title}
                authors={book.authors}
                imageUrl={book.thumbnailUrl}
                size="grid"
                className="mb-3 w-full"
              />
            </BookLink>
          </li>
        ))}
      </ul>
    </Section>
  );
}

const lines = 5;

/** The latest of each person, and behind "Show all" everything. */
export function Lately() {
  const { t } = useTranslation(["today", "reading"]);
  const hasHousehold = useHousehold();
  const format = useFormat();
  const activity = useActivity();
  const [isAll, setAll] = useState(false);
  const { has } = useHeld();
  if (!hasHousehold) return null;
  const thisYear = new Date().getFullYear();
  const events = (activity.data?.pages[0]?.items ?? []).filter(
    ({ book }) => !has(heldBook(book.id)),
  );
  const latest = events
    .filter(
      ({ user }, at) =>
        events.findIndex((event) => event.user.id === user.id) === at,
    )
    .slice(0, lines);
  if (activity.data && events.length === 0) return null;

  return (
    <Section
      id="today-lately"
      title={t("lately")}
      aside={
        events.length > 0 && (
          <Button
            variant="ghost"
            size="small"
            aria-expanded={isAll}
            onClick={() => setAll(!isAll)}
          >
            {t(isAll ? "reading:showLess" : "reading:showAll")}
          </Button>
        )
      }
    >
      {activity.isLoadingError && (
        <QueryError
          error={activity.error}
          onRetry={() => void activity.refetch()}
        />
      )}
      {isAll ? (
        <ActivityFeed activity={activity} labelledBy="today-lately" />
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(300px,100%),1fr))] gap-x-10">
          {latest.map((event) => {
            const date = eventDate(event);
            return (
              <li
                key={event.user.id}
                className="flex items-center gap-3 border-border border-t py-2.5"
              >
                <Avatar
                  id={event.user.id}
                  name={event.user.name}
                  className="size-8 text-sm"
                />
                <p className="min-w-0 flex-1 text-sm">
                  <ActivityHeadline event={event} />
                </p>
                <span className="shrink-0 text-ink-muted text-xs">
                  {date.getFullYear() === thisYear
                    ? format.dayMonth(date)
                    : format.date(date)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}
