import { fromIsoDate } from "@hootshelf/core";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Trans, useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { PageHeader } from "../../components/shell/page-header";
import { Button } from "../../components/ui/button";
import { Segmented } from "../../components/ui/segmented";
import { useDocumentTitle } from "../../lib/document-title";
import { useFormat } from "../../lib/format";
import { BookCover } from "../books/book-cover";
import { HouseholdWishlists } from "../wishlist/household-wishlists";
import { MemberAvatar } from "./member-avatar";
import {
  type HouseholdActivityEvent,
  householdActivityQuery,
  householdCurrentQuery,
} from "./queries";
import { Stars } from "./review";

const sectionTitle =
  "font-serif text-section max-md:font-semibold max-md:font-sans max-md:text-ink-muted max-md:text-xs max-md:uppercase max-md:leading-[18px] max-md:tracking-[0.06em]";
const muted = "text-ink-muted text-sm leading-5";

const singleKeys = {
  started: {
    other: "household.activity.started",
    own: "household.activity.ownStarted",
  },
  finished: {
    other: "household.activity.finished",
    own: "household.activity.ownFinished",
  },
  abandoned: {
    other: "household.activity.abandoned",
    own: "household.activity.ownAbandoned",
  },
  added: {
    other: "household.activity.added",
    own: "household.activity.ownAdded",
  },
} as const;

const inlineBookLink =
  "font-semibold text-ink [overflow-wrap:anywhere] no-underline hover:text-ink hover:underline";

export function eventDate(event: HouseholdActivityEvent) {
  return event.at !== null ? new Date(event.at) : fromIsoDate(event.day);
}

export function ActivityHeadline({ event }: { event: HouseholdActivityEvent }) {
  if (
    event.kind === "added" &&
    event.bookCount > 1 &&
    event.books.length >= 2
  ) {
    const [first, second] = event.books;
    if (!first || !second) return null;
    const extra = event.bookCount - 2;
    const i18nKey =
      extra === 0
        ? event.own
          ? "household.activity.ownAddedTwo"
          : "household.activity.addedTwo"
        : event.own
          ? "household.activity.ownAddedMany"
          : "household.activity.addedMany";
    return (
      <Trans
        ns="reading"
        i18nKey={i18nKey}
        count={extra}
        values={{
          name: event.user.name,
          first: first.title,
          second: second.title,
          count: extra,
        }}
        components={{
          1: (
            <Link
              to="/books/$bookId"
              params={{ bookId: first.id }}
              className={inlineBookLink}
            />
          ),
          2: (
            <Link
              to="/books/$bookId"
              params={{ bookId: second.id }}
              className={inlineBookLink}
            />
          ),
        }}
      />
    );
  }

  const i18nKey = singleKeys[event.kind][event.own ? "own" : "other"];
  return (
    <Trans
      ns="reading"
      i18nKey={i18nKey}
      values={{
        name: event.user.name,
        title: event.book.title,
      }}
      components={{
        1: (
          <Link
            to="/books/$bookId"
            params={{ bookId: event.book.id }}
            className={inlineBookLink}
          />
        ),
      }}
    />
  );
}

function FeedCard({
  event,
  formattedDate,
}: {
  event: HouseholdActivityEvent;
  formattedDate: string;
}) {
  const isBatch = event.kind === "added" && event.bookCount > 1;
  const remainingCovers = event.bookCount - event.books.length;

  return (
    <li className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 md:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <MemberAvatar name={event.user.name} own={event.own} />
          <p className="min-w-0 text-sm leading-5">
            <ActivityHeadline event={event} />
          </p>
        </div>
        <span className="shrink-0 pt-1 text-ink-muted text-xs leading-4">
          {formattedDate}
        </span>
      </div>

      {isBatch ? (
        <div className="flex flex-wrap items-center gap-2.5 pl-9">
          {event.books.map((book) => (
            <Link
              key={book.id}
              to="/books/$bookId"
              params={{ bookId: book.id }}
              title={book.title}
              className="shrink-0 transition-opacity hover:opacity-85"
            >
              <BookCover
                id={book.id}
                title={book.title}
                authors={book.authors}
                imageUrl={book.thumbnailUrl}
                size="small"
                className="h-[72px] w-12"
              />
            </Link>
          ))}
          {remainingCovers > 0 && (
            <Link
              to="/library"
              className="flex h-[72px] w-12 shrink-0 items-center justify-center rounded-[2px_4px_4px_2px] border border-border bg-chip font-semibold text-ink-muted text-xs no-underline hover:border-control-hover hover:text-ink"
            >
              +{remainingCovers}
            </Link>
          )}
        </div>
      ) : (
        <div className="flex gap-3.5 pl-9">
          <Link
            to="/books/$bookId"
            params={{ bookId: event.book.id }}
            tabIndex={-1}
            aria-hidden
            className="shrink-0"
          >
            <BookCover
              id={event.book.id}
              title={event.book.title}
              authors={event.book.authors}
              imageUrl={event.book.thumbnailUrl}
              size="small"
              className="h-[84px] w-14"
            />
          </Link>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <Link
              to="/books/$bookId"
              params={{ bookId: event.book.id }}
              className="font-semibold font-serif text-base text-ink leading-snug [overflow-wrap:anywhere] no-underline hover:text-ink hover:underline"
            >
              {event.book.title}
            </Link>
            {event.book.authors.length > 0 && (
              <p className="text-ink-muted text-xs leading-4 [overflow-wrap:anywhere]">
                {event.book.authors.join(", ")}
              </p>
            )}
            {event.rating !== null && (
              <div className="pt-0.5">
                <Stars rating={event.rating} size={15} />
              </div>
            )}
            {event.note && (
              <blockquote className="mt-1 line-clamp-4 whitespace-pre-line border-border border-l-2 pl-3 text-ink text-sm leading-relaxed">
                {event.note}
              </blockquote>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

const views = ["activity", "wishlists"] as const;
export type HouseholdView = (typeof views)[number];

export function HouseholdPage({
  view,
  onViewChange,
}: {
  view: HouseholdView;
  onViewChange: (view: HouseholdView) => void;
}) {
  const { t } = useTranslation("reading");
  const { t: tWishlist } = useTranslation("wishlist");
  useDocumentTitle(t("household.title"));
  const wishlists = view === "wishlists";

  return (
    <>
      <PageHeader title={t("household.title")} />
      <Segmented
        kind="switch"
        label={tWishlist("household.switchLabel")}
        className="-mt-2 mb-5 grid w-full max-w-68 grid-cols-2"
        itemClassName="px-2"
        items={views.map((value) => ({
          value,
          label: tWishlist(`household.${value}`),
        }))}
        value={view}
        onChange={onViewChange}
      />
      <div className="flex flex-col gap-7">
        {wishlists ? (
          <>
            <p className="-mb-2 text-ink-muted text-sm leading-5">
              {tWishlist("household.hint")}
            </p>
            <HouseholdWishlists />
          </>
        ) : (
          <Activity />
        )}
      </div>
    </>
  );
}

function Activity() {
  const { t } = useTranslation("reading");
  const current = useQuery(householdCurrentQuery);
  const activity = useActivity();

  const readingNow = current.data?.items ?? [];

  return (
    <>
      {current.isError && !current.data && (
        <QueryError
          error={current.error}
          onRetry={() => void current.refetch()}
        />
      )}
      {readingNow.length > 0 && (
        <section
          aria-labelledby="household-reading-now"
          className="flex flex-col gap-3"
        >
          <h2 id="household-reading-now" className={sectionTitle}>
            {t("household.readingNow")}
          </h2>
          <ul
            aria-labelledby="household-reading-now"
            className="grid grid-cols-[repeat(auto-fill,minmax(min(220px,100%),1fr))] gap-2.5"
          >
            {readingNow.map((item) => (
              <li key={item.id} className="min-w-0">
                <Link
                  to="/books/$bookId"
                  params={{ bookId: item.book.id }}
                  className="flex items-center gap-3 rounded-xl border border-border bg-surface p-2.5 text-ink no-underline hover:border-control-hover hover:text-ink"
                >
                  <BookCover
                    id={item.book.id}
                    title={item.book.title}
                    authors={item.book.authors}
                    imageUrl={item.book.thumbnailUrl}
                    size="spine"
                    className="shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-sm leading-5">
                      {item.book.title}
                    </div>
                    <div className="truncate text-ink-muted text-xs leading-[18px]">
                      {item.user.name}
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section
        aria-labelledby="household-activity-title"
        className="flex flex-col gap-3"
      >
        <h2 id="household-activity-title" className={sectionTitle}>
          {t("household.recentActivity")}
        </h2>
        <ActivityFeed
          activity={activity}
          labelledBy="household-activity-title"
        />
      </section>
    </>
  );
}

export const useActivity = () => useInfiniteQuery(householdActivityQuery);

/** What has happened in the household, the newest first, page by page. */
export function ActivityFeed({
  activity,
  labelledBy,
}: {
  activity: ReturnType<typeof useActivity>;
  labelledBy: string;
}) {
  const { t } = useTranslation("reading");
  const format = useFormat();
  const items = activity.data?.pages.flatMap((page) => page.items) ?? [];
  const thisYear = new Date().getFullYear();

  return (
    <>
      {activity.isError ? (
        <QueryError
          error={activity.error}
          onRetry={() => void activity.refetch()}
        />
      ) : activity.data && items.length === 0 ? (
        <p className={muted}>{t("household.empty")}</p>
      ) : (
        items.length > 0 && (
          <>
            <ul
              aria-labelledby={labelledBy}
              className="grid grid-cols-[repeat(auto-fill,minmax(min(420px,100%),1fr))] gap-3 md:gap-4"
            >
              {items.map((event) => {
                const date = eventDate(event);
                const formattedDate =
                  date.getFullYear() === thisYear
                    ? format.dayMonth(date)
                    : format.date(date);
                return (
                  <FeedCard
                    key={`${event.kind}:${event.id}`}
                    event={event}
                    formattedDate={formattedDate}
                  />
                );
              })}
            </ul>
            {activity.hasNextPage && (
              <Button
                variant="secondary"
                pending={activity.isFetchingNextPage}
                onClick={() => void activity.fetchNextPage()}
                className="self-center"
              >
                {t("household.showMore")}
              </Button>
            )}
          </>
        )
      )}
    </>
  );
}
