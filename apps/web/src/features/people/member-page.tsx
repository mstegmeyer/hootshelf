import { fromIsoDate } from "@hootshelf/core";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "@tanstack/react-router";
import { Plus, Share } from "lucide-react";
import {
  type ComponentProps,
  type ReactNode,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { NotFoundPage } from "../../components/shell/error-states";
import { PageHeader } from "../../components/shell/page-header";
import { Button, buttonVariants } from "../../components/ui/button";
import { LoadMore } from "../../components/ui/load-more";
import { cn } from "../../lib/cn";
import { useDocumentTitle } from "../../lib/document-title";
import { besideInGrid, useDrag } from "../../lib/drag";
import { useFormat } from "../../lib/format";
import { useHeld } from "../../lib/held";
import { instanceQuery, sessionQuery } from "../../lib/session";
import { BookCover } from "../books/book-cover";
import { heldBook } from "../books/removal";
import { useIsCleared } from "../reading/clear-status";
import {
  currentQuery,
  householdCurrentQuery,
  wantQuery,
} from "../reading/queries";
import { Stars } from "../reading/review";
import { MoveMenu, type Pages, useWantOrder } from "../reading/want-order";
import { barBooksQuery, membersQuery } from "../statistics/queries";
import { MemberWishes } from "../wishlist/household-wishlists";
import { wishlistLinkQuery } from "../wishlist/queries";
import { ShareWishlist } from "../wishlist/share-dialog";
import { WishlistPreview } from "../wishlist/wishlist-preview";
import { Section, SectionError } from "./section";

/** How many of the latest finished books show. */
const latest = 6;

/** Somebody in the household, or oneself. */
export function MemberPage({ userId }: { userId: string }) {
  const members = useQuery(membersQuery);
  const { data: session } = useQuery(sessionQuery);
  const member = members.data?.find(({ id }) => id === userId);
  if (!member) {
    if (members.isLoadingError) return <SectionError queries={[members]} />;
    return members.data ? <NotFoundPage /> : null;
  }
  return <Member {...member} isYou={session?.user.id === userId} />;
}

function Member({
  id,
  name,
  isYou,
}: {
  id: string;
  name: string;
  isYou: boolean;
}) {
  const { t } = useTranslation(["people", "reading"]);
  useDocumentTitle(name);
  const format = useFormat();
  const year = new Date().getFullYear();
  const own = useQuery({ ...currentQuery, enabled: isYou });
  const others = useQuery({ ...householdCurrentQuery, enabled: !isYou });
  const finished = useQuery(barBooksQuery(id, { kind: "finished", year }));
  const isCleared = useIsCleared();
  const { has } = useHeld();
  const current = isYou ? own : others;
  const books = isYou
    ? own.data?.items
        .filter((item) => !isCleared({ id: item.id, status: "reading" }))
        .map(({ book }) => book)
    : others.data?.items
        .filter((item) => item.user.id === id)
        .map(({ book }) => book);
  const reading = books?.filter((book) => !has(heldBook(book.id)));
  const done = (finished.data ?? [])
    .filter(({ book }) => !has(heldBook(book.id)))
    .slice(0, latest);
  // What comes in above would push the rest away from under a finger.
  const isAwaited = [current, finished].some(
    (query) => query.isLoading && query.failureCount === 0,
  );

  return (
    <>
      <PageHeader title={name} />
      {!isAwaited && (
        <div className="flex flex-col gap-10">
          <Section title={t("reading:household.readingNow")}>
            {current.isLoadingError ? (
              <SectionError queries={[current]} />
            ) : reading?.length === 0 ? (
              <p className="text-ink-muted">
                {t(isYou ? "home.youReadNothing" : "home.readsNothing")}
              </p>
            ) : (
              <Books>
                {reading?.map((book) => (
                  <BookRow key={book.id} book={book} />
                ))}
              </Books>
            )}
          </Section>
          {finished.isLoadingError ? (
            <SectionError queries={[finished]} />
          ) : (
            done.length > 0 && (
              <Section title={t("member.finished")}>
                <Books>
                  {done.map(({ readingId, book, endedOn, rating }) => (
                    <BookRow key={readingId} book={book}>
                      {endedOn && (
                        <span className="text-[13px] text-ink-muted">
                          {format.dayMonth(fromIsoDate(endedOn))}
                        </span>
                      )}
                      {rating && <Stars rating={rating} size={15} />}
                    </BookRow>
                  ))}
                </Books>
              </Section>
            )
          )}
          <Link
            to="/journal"
            search={{ who: isYou ? undefined : id }}
            className="-mt-6 self-start font-semibold text-sm [overflow-wrap:anywhere]"
          >
            {isYou
              ? t("member.yearYou", { year })
              : t("member.year", { name, year })}
          </Link>
          {isYou ? <OwnWishes userId={id} /> : <MemberWishes userId={id} />}
        </div>
      )}
    </>
  );
}

function Books(props: ComponentProps<"ul">) {
  return (
    <ul
      {...props}
      className="grid @min-[34rem]:grid-cols-2 @min-[52rem]:grid-cols-3 gap-x-9 gap-y-4"
    />
  );
}

/** Where the dragged book would land. */
function Gap({ className }: { className: string }) {
  return (
    <span
      aria-hidden
      data-gap
      className={cn(
        "absolute inset-y-0 w-[3px] rounded-full bg-accent",
        className,
      )}
    />
  );
}

function BookRow({
  book,
  linkProps,
  className,
  menu,
  children,
}: {
  book: {
    id: string;
    title: string;
    authors: string[];
    thumbnailUrl: string | null;
  };
  linkProps?: ComponentProps<"a">;
  className?: string;
  /** Beside the link. */
  menu?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li className={cn("flex min-w-0 items-center gap-1", className)}>
      <Link
        {...linkProps}
        to="/books/$bookId"
        params={{ bookId: book.id }}
        className="group flex min-w-0 flex-1 select-none items-center gap-3 text-ink no-underline hover:text-ink"
      >
        <BookCover
          id={book.id}
          title={book.title}
          authors={book.authors}
          imageUrl={book.thumbnailUrl}
          size="small"
          className="h-[75px] w-[50px] shrink-0"
        />
        <span className="flex min-w-0 flex-col gap-0.5 [overflow-wrap:anywhere]">
          <span data-title className="font-semibold group-hover:underline">
            {book.title}
          </span>
          <span className="text-[13px] text-ink-muted">
            {book.authors.join(", ")}
          </span>
          {children}
        </span>
      </Link>
      {menu}
    </li>
  );
}

const wished = wantQuery("wishlist");

function OwnWishes({ userId }: { userId: string }) {
  const { t } = useTranslation(["people", "reading", "wishlist"]);
  const list = useInfiniteQuery(wished);
  const isCleared = useIsCleared();
  const { has } = useHeld();
  const { data: instance } = useQuery(instanceQuery);
  const { data: link } = useQuery({
    ...wishlistLinkQuery,
    enabled: instance?.capabilities.wishlistLinks === true,
  });
  const [sharing, setSharing] = useState(false);
  const first = list.data?.pages[0];
  const shown = (data: Pages | undefined) =>
    (data?.pages.flatMap((page) => page.items) ?? []).filter(
      (item) =>
        !has(heldBook(item.book.id)) &&
        !isCleared({ id: item.id, status: "want" }),
    );
  const items = shown(list.data);
  const loaded = list.data?.pages.flatMap((page) => page.items).length ?? 0;
  const { move, toEnd, said, menuButton } = useWantOrder({
    query: wished,
    list,
    items,
    shown,
    total: (first?.total ?? 0) - (loaded - items.length),
  });
  const grid = useRef<HTMLUListElement>(null);
  const [gap, setGap] = useState<string>();
  const dropAt = (item: string, at: { x: number; y: number }) =>
    besideInGrid(
      Array.from(
        grid.current?.querySelectorAll<HTMLElement>("[data-drag]") ?? [],
        (element) => {
          const { left, top, right, bottom } =
            element.parentElement?.getBoundingClientRect() ?? new DOMRect();
          const key = element.dataset.drag ?? "";
          return { key, left, top, right, bottom };
        },
      ),
      at,
      item,
    );
  const drag = useDrag({
    onDrop: (item, _, at) => {
      const beside = dropAt(item, at);
      if (beside) move(item, beside);
    },
    onOver: (target, at) => {
      const beside = target && drag.dragging ? dropAt(drag.dragging, at) : null;
      setGap(
        beside
          ? "before" in beside
            ? `before:${beside.before}`
            : `after:${beside.after}`
          : undefined,
      );
    },
  });
  const isShown = first !== undefined;
  const section = useRef<HTMLElement>(null);
  const isLinked = useLocation({ select: ({ hash }) => hash === "wishes" });
  useLayoutEffect(() => {
    if (isLinked && isShown) section.current?.scrollIntoView();
  }, [isLinked, isShown]);

  if (list.isLoadingError) return <SectionError queries={[list]} />;
  if (!first) return null;
  return (
    <Section
      ref={section}
      id="wishes"
      title={t("wishlist.title")}
      action={
        <div className="flex flex-wrap gap-2">
          {/* An empty list is still shared while a link to it is on. */}
          {(first.total > 0 || link?.token) && (
            <Button
              variant="secondary"
              aria-expanded={sharing}
              onClick={() => setSharing((open) => !open)}
            >
              <Share aria-hidden size={16} />
              {t("wishlist:preview.share")}
            </Button>
          )}
          <Link
            to="/people/home/$userId"
            params={{ userId }}
            search={{ add: true, own: "reading-list" }}
            resetScroll={false}
            className={buttonVariants({ variant: "secondary" })}
          >
            <Plus aria-hidden size={18} />
            {t("wishlist.add")}
          </Link>
        </div>
      }
    >
      {sharing && (
        <div className="@container">
          <div className="grid @min-[44rem]:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] items-start gap-5">
            <section
              aria-label={t("wishlist:preview.share")}
              className="flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-surface p-5"
            >
              <ShareWishlist />
            </section>
            <WishlistPreview />
          </div>
        </div>
      )}
      {items.length === 0 ? (
        <p className="text-ink-muted">{t("reading:wishlist.empty")}</p>
      ) : (
        <Books ref={grid} {...drag.targetProps("wishes")}>
          {items.map(({ id, book }, at) => (
            <BookRow
              key={id}
              book={book}
              linkProps={{ draggable: false, ...drag.itemProps(book.id) }}
              className={cn(
                "relative",
                drag.dragging === book.id && "opacity-40",
              )}
              menu={
                <MoveMenu
                  title={book.title}
                  triggerRef={menuButton(book.id)}
                  first={items[0]?.book.id}
                  previous={items[at - 1]?.book.id}
                  next={items[at + 1]?.book.id}
                  hasMore={list.hasNextPage}
                  onMove={(beside) => move(book.id, beside, true)}
                  onToEnd={() => void toEnd(book.id)}
                  className="bg-transparent"
                />
              }
            >
              {gap === `before:${book.id}` && <Gap className="-left-2" />}
              {gap === `after:${book.id}` && <Gap className="-right-2" />}
            </BookRow>
          ))}
        </Books>
      )}
      <span aria-live="polite" className="sr-only">
        {said}
      </span>
      <LoadMore list={list}>{t("reading:loadMore")}</LoadMore>
    </Section>
  );
}
