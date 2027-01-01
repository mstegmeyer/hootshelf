import { todayIso } from "@hootshelf/core";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { BookOpen } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { ActionButton, ActionReason } from "../../components/ui/action-button";
import { useAction } from "../../components/ui/use-action";
import { api, unwrap } from "../../lib/api";
import { cn } from "../../lib/cn";
import { besideAt, useDrag } from "../../lib/drag";
import { useHeld } from "../../lib/held";
import { whileHere } from "../../lib/page-left";
import { BookCover } from "../books/book-cover";
import { lateIn } from "../books/book-page-loading";
import { heldBook } from "../books/removal";
import { travelTo } from "../books/travelling-cover";
import { useDropClearing, useIsCleared } from "../reading/clear-status";
import { awaitMoves } from "../reading/open-moves";
import {
  type ReadingItem,
  refreshReading,
  wantQuery,
} from "../reading/queries";
import { MoveMenu, type Pages, useWantOrder } from "../reading/want-order";
import { useStartRefusal } from "./stopped-list";

const wanted = wantQuery("within");

/** What you want to read that is within reach, in the order you give it. */
export function WantShelf() {
  const { t } = useTranslation(["journal", "common"]);
  const list = useInfiniteQuery(wanted);
  const isCleared = useIsCleared();
  const { has } = useHeld();
  const strip = useRef<HTMLOListElement>(null);
  const [gap, setGap] = useState<string>();

  const shown = (data: Pages | undefined) =>
    (data?.pages.flatMap((page) => page.items) ?? []).filter(
      ({ id, book, borrowedFrom }) =>
        !isCleared({ id, status: "want" }) &&
        (borrowedFrom !== null || !has(heldBook(book.id))),
    );
  const items = shown(list.data);
  const loaded = list.data?.pages.flatMap((page) => page.items).length ?? 0;
  const total = (list.data?.pages[0]?.total ?? 0) - (loaded - items.length);

  const { move, toEnd, said, menuButton, refocus } = useWantOrder({
    query: wanted,
    list,
    items,
    shown,
    total,
  });

  const dropAt = (item: string, x: number) =>
    besideAt(
      Array.from(
        strip.current?.querySelectorAll<HTMLElement>("[data-drag]") ?? [],
        (element) => {
          const { left, right } = element.getBoundingClientRect();
          return { key: element.dataset.drag ?? "", start: left, end: right };
        },
      ),
      x,
      item,
    );
  const drag = useDrag({
    onDrop: (item, _, at) => {
      const beside = dropAt(item, at.x);
      if (beside) move(item, beside);
    },
    onOver: (target, at) => {
      const beside =
        target && drag.dragging ? dropAt(drag.dragging, at.x) : null;
      setGap(
        beside
          ? "before" in beside
            ? `before:${beside.before}`
            : `after:${beside.after}`
          : undefined,
      );
    },
  });

  // Removing the first card takes the focus from its button.
  const heading = useRef<HTMLHeadingElement>(null);

  const focusNextStart = () => {
    refocus.current = () =>
      strip.current?.querySelector<HTMLElement>("[data-start] button") ??
      heading.current;
  };

  const nearEnd = (element: HTMLElement) => {
    const left = element.scrollWidth - element.scrollLeft - element.clientWidth;
    if (left < 600 && list.hasNextPage && !list.isFetching) {
      void list.fetchNextPage();
    }
  };

  const body = () => {
    if (list.isError && !list.data) {
      return (
        <QueryError error={list.error} onRetry={() => void list.refetch()} />
      );
    }
    if (!list.data) {
      return (
        <div aria-hidden className="flex gap-[13px] overflow-hidden py-1">
          {Array.from({ length: 7 }, (_, at) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: they never change
              key={at}
              className={cn(
                "h-[198px] w-[132px] shrink-0 rounded-md bg-segment",
                lateIn.className,
              )}
              style={lateIn.style}
            />
          ))}
        </div>
      );
    }
    if (items.length === 0) {
      return (
        <p className="text-ink-muted">
          {t("want.empty")}{" "}
          <Link
            to="/"
            className="inline-flex min-h-11 items-center font-semibold text-accent-hover underline underline-offset-2"
          >
            {t("common:nav.library")}
          </Link>
        </p>
      );
    }
    return (
      <ol
        ref={strip}
        {...drag.targetProps("want")}
        onScroll={(event) => nearEnd(event.currentTarget)}
        className="-mx-1 flex gap-[13px] overflow-x-auto px-1 py-1"
      >
        {items.map((item, at) => {
          const { book } = item;
          return (
            <li
              key={item.id}
              className={cn(
                "group relative flex w-[132px] shrink-0 flex-col items-start gap-2",
                drag.dragging === book.id && "opacity-40",
              )}
            >
              {gap === `before:${book.id}` && <Gap className="-left-1" />}
              {gap === `after:${book.id}` && <Gap className="-right-1" />}
              <Link
                to="/books/$bookId"
                params={{ bookId: book.id }}
                draggable={false}
                {...drag.itemProps(book.id)}
                onClick={(event) => travelTo(book.id, event.currentTarget)}
                className="block w-full select-none text-ink no-underline hover:text-ink"
              >
                <BookCover
                  id={book.id}
                  title={book.title}
                  authors={book.authors}
                  imageUrl={book.thumbnailUrl}
                  size="grid"
                  travels
                  className="w-full rounded-md p-3"
                />
                <span className="mt-2 block font-semibold text-[15px] leading-tight">
                  {book.title}
                </span>
                <span className="block text-ink-muted text-sm">
                  {book.authors.join(", ")}
                </span>
              </Link>
              <MoveMenu
                title={book.title}
                triggerRef={menuButton(book.id)}
                first={items[0]?.book.id}
                previous={items[at - 1]?.book.id}
                next={items[at + 1]?.book.id}
                hasMore={list.hasNextPage}
                onMove={(beside) => move(book.id, beside, true)}
                onToEnd={() => void toEnd(book.id)}
                className="absolute top-2.5 right-1.5 opacity-0 shadow-float focus-visible:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100 touch:opacity-100"
              />
              {at === 0 && (
                <Start key={book.id} item={item} onLeave={focusNextStart} />
              )}
            </li>
          );
        })}
      </ol>
    );
  };

  return (
    <section aria-labelledby="want-title" className="mt-6 flex flex-col gap-2">
      <h2
        ref={heading}
        id="want-title"
        tabIndex={-1}
        className="font-[640] font-serif text-[21px]"
      >
        {t("want.title")}
      </h2>
      {/* As tall as a strip of covers, so nothing below moves with the answer. */}
      <div
        className={cn(
          !(list.data && items.length === 0) &&
            "min-h-[275px] touch:min-h-[283px]",
        )}
      >
        {body()}
      </div>
      <span aria-live="polite" className="sr-only">
        {said}
      </span>
    </section>
  );
}

/** Where the dragged book would land. */
function Gap({ className }: { className: string }) {
  return (
    <span
      aria-hidden
      data-gap
      className={cn(
        "absolute top-0 h-[198px] w-[3px] rounded-full bg-accent",
        className,
      )}
    />
  );
}

function Start({
  item,
  onLeave,
}: {
  item: ReadingItem;
  /** The button goes while it has the focus. */
  onLeave: () => void;
}) {
  const { t } = useTranslation("journal");
  const queryClient = useQueryClient();
  const dropClearing = useDropClearing();
  const refusal = useStartRefusal();
  const { id, book, startedOn } = item;
  const box = useRef<HTMLDivElement>(null);
  const left = useRef(onLeave);
  left.current = onLeave;
  useLayoutEffect(() => {
    const element = box.current;
    return () => {
      if (element?.contains(document.activeElement)) left.current();
    };
  }, []);
  const put = (status: "reading" | "want", seen: "reading" | "want") =>
    unwrap(
      api.reading.books[":bookId"].$put({
        param: { bookId: book.id },
        json: {
          status,
          date: todayIso(),
          ifCurrent: { id, status: seen },
        },
      }),
    );
  const action = useAction({
    run: async () => {
      await whileHere(awaitMoves(book.id));
      dropClearing(book.id);
      // A refusal means the list is old.
      await put("reading", "want").finally(
        () => void refreshReading(queryClient),
      );
      return startedOn;
    },
    undo: async (date) => {
      await put("want", "reading");
      // Starting gave it today's where it had none.
      await unwrap(
        api.reading.books[":bookId"]["start-date"].$put({
          param: { bookId: book.id },
          json: { date },
        }),
      );
      await refreshReading(queryClient);
    },
    gone: t("want.started", { title: book.title }),
    errorMessage: (error) => refusal(error, book.title),
  });
  return (
    <div ref={box} data-start className="contents">
      <ActionButton
        action={action}
        icon={<BookOpen aria-hidden size={16} />}
        words={{ idle: t("want.start"), done: t("want.start") }}
        size="small"
        about={book.title}
      />
      <ActionReason action={action} />
    </div>
  );
}
