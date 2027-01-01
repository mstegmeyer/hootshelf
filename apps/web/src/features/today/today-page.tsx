import { actionTimes, toneOf } from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { type MouseEvent, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { AccountMenu } from "../../components/shell/account-menu";
import { QueryError } from "../../components/shell/error-states";
import { Sheet, Stage } from "../../components/shell/stage";
import { buttonVariants } from "../../components/ui/button";
import { cn } from "../../lib/cn";
import { useDocumentTitle } from "../../lib/document-title";
import { useHeld } from "../../lib/held";
import { useRoom } from "../../lib/room";
import { sessionQuery } from "../../lib/session";
import { useToday } from "../../lib/use-today";
import { BookCover } from "../books/book-cover";
import { heldBook } from "../books/removal";
import { useFind } from "../find/use-find";
import { summaryQuery } from "../library/queries";
import { WaysToBegin } from "../library/ways-to-begin";
import { useIsCleared } from "../reading/clear-status";
import { currentQuery, type ReadingItem } from "../reading/queries";
import { statisticsQuery } from "../statistics/queries";
import { Goal } from "./goal";
import { Hero, NothingOpen } from "./hero";
import { Lately, NewOnShelves, ReadingAtHome } from "./lately";
import { NeedsBell } from "./needs";
import { useNeeds } from "./use-needs";

const chosenKey = "today.book";
const besides = 5;

/**
 * Which of the open books is on the stage: the one chosen here, else the one
 * that stood there, else the latest. An answer from elsewhere can put another
 * one there right before a press, so presses are swallowed for a moment then.
 */
function useStageBook(items: ReadingItem[] | undefined) {
  const [chosen, setChosen] = useState(() => localStorage.getItem(chosenKey));
  const stood = useRef<string | undefined>(undefined);
  const byHand = useRef<string | null>(null);
  const lockedUntil = useRef(0);
  const find = (id: string | null | undefined) =>
    items?.find(({ book }) => book.id === id);
  const shown = find(chosen) ?? find(stood.current) ?? items?.[0];
  const id = items && (shown?.book.id ?? "");

  useLayoutEffect(() => {
    if (id === undefined) return;
    const isOther = stood.current !== undefined && stood.current !== id;
    if (isOther && byHand.current !== id) {
      lockedUntil.current = performance.now() + actionTimes.done;
    }
    stood.current = id;
    byHand.current = null;
  }, [id]);

  return {
    shown,
    /** `isByHand` says that the person asked to see it now. */
    choose(bookId: string, isByHand: boolean) {
      if (isByHand) byHand.current = bookId;
      localStorage.setItem(chosenKey, bookId);
      setChosen(bookId);
    },
    swallow(event: MouseEvent) {
      if (performance.now() >= lockedUntil.current) return;
      event.preventDefault();
      event.stopPropagation();
    },
  };
}

export function TodayPage() {
  const { open: openFind } = useFind();
  const { t, i18n } = useTranslation("today");
  useDocumentTitle(t("title"));
  const today = useToday();
  const userId = useQuery(sessionQuery).data?.user.id;
  const current = useQuery(currentQuery);
  const stats = useQuery({
    ...statisticsQuery(userId, Number(today.slice(0, 4))),
    enabled: !!userId,
  });
  const loans = useNeeds().queries;
  const summary = useQuery(summaryQuery);
  const isCleared = useIsCleared();
  const { has } = useHeld();
  // These push the buttons around when they come, and a tap at that moment
  // would be lost: nothing shows until all are there or have failed once.
  const isSettling = [current, stats, summary, ...loans].some(
    (query) => query.isLoading && query.failureCount === 0,
  );
  const items = current.data?.items.filter(
    ({ id, book }) =>
      !isCleared({ id, status: "reading" }) && !has(heldBook(book.id)),
  );
  const stage = useStageBook(items);
  const { shown } = stage;
  const isNew = !shown && summary.data?.known === 0;
  const [moving, setMoving] = useState<string[]>([]);
  useRoom(current.isPending ? undefined : toneOf(shown?.book.coverUrl ?? null));

  const putOnStage = (bookId: string) => {
    const canMove =
      "startViewTransition" in document &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!canMove || !shown) {
      stage.choose(bookId, true);
      return;
    }
    flushSync(() => setMoving([shown.book.id, bookId]));
    const transition = document.startViewTransition(() =>
      flushSync(() => stage.choose(bookId, true)),
    );
    void transition.finished.finally(() => setMoving([]));
  };

  const others = items?.filter(({ book }) => book.id !== shown?.book.id) ?? [];
  const day = new Intl.DateTimeFormat(i18n.resolvedLanguage, {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());

  return (
    <>
      <Stage
        aria-label={t("books")}
        onClickCapture={stage.swallow}
        className={cn(isSettling && "*:invisible")}
      >
        <div className="mb-5 flex min-h-11 items-center gap-1 md:mb-6">
          <p className="font-[560] text-[15px] text-ink-muted max-md:flex-1">
            {day}
          </p>
          <NeedsBell />
          <div className="md:hidden">
            <AccountMenu variant="avatar" />
          </div>
        </div>
        {current.isLoadingError ? (
          <QueryError
            error={current.error}
            onRetry={() => void current.refetch()}
          />
        ) : shown ? (
          // The others come below the book, and above it where there is room.
          <div className="flex flex-col">
            <Hero
              item={shown}
              moving={moving.length > 0}
              onFinish={() => stage.choose(shown.book.id, false)}
              others={
                <Others items={others} moving={moving} onChoose={putOnStage} />
              }
            />
          </div>
        ) : isNew ? (
          <WaysToBegin />
        ) : (
          items && <NothingOpen onStart={(id) => stage.choose(id, true)} />
        )}
        <button
          type="button"
          onClick={() => openFind({ own: "borrowed", start: true })}
          className={cn(
            buttonVariants({ variant: "glass", size: "small" }),
            "mt-6",
          )}
        >
          <Plus aria-hidden size={16} />
          {t("addReading")}
        </button>
      </Stage>
      <Sheet className={cn("flex flex-col gap-10", isSettling && "invisible")}>
        <Goal />
        <ReadingAtHome />
        <NewOnShelves />
        <Lately />
      </Sheet>
    </>
  );
}

/** The other open books, one press from the stage. */
function Others({
  items,
  moving,
  onChoose,
}: {
  items: ReadingItem[];
  moving: string[];
  onChoose: (bookId: string) => void;
}) {
  const { t } = useTranslation("today");
  if (items.length === 0) return null;
  const more = items.length - besides;
  return (
    <ul className="@[900px]:-order-1 @[900px]:-mt-11 mt-6 flex items-end gap-3 @[900px]:mb-6 @[900px]:self-end">
      {items.slice(0, besides).map(({ book, page, time }) => {
        const total = time !== null ? book.duration : book.pageCount;
        const share = total ? Math.min(1, (time ?? page ?? 0) / total) : 0;
        return (
          <li key={book.id} className="w-[50px] @[900px]:w-[62px]">
            <button
              type="button"
              aria-label={t("show", { title: book.title })}
              onClick={() => onChoose(book.id)}
              className="block w-full cursor-pointer rounded-sm opacity-92 transition-[translate,opacity] duration-(--d-snap) ease-snap hover:-translate-y-[7px] hover:opacity-100"
            >
              <span
                className="block"
                style={
                  moving.includes(book.id)
                    ? {
                        viewTransitionName: `stage-${book.id}`,
                        viewTransitionClass: "stage-cover",
                      }
                    : undefined
                }
              >
                <BookCover
                  id={book.id}
                  title={book.title}
                  authors={book.authors}
                  imageUrl={book.thumbnailUrl}
                  size="small"
                  className="aspect-[2/3] h-auto w-full"
                />
              </span>
              <span
                aria-hidden
                className="mt-2 block h-1 overflow-hidden rounded-round bg-chip"
              >
                <span
                  className="block h-full bg-amber"
                  style={{ width: `${share * 100}%` }}
                />
              </span>
            </button>
          </li>
        );
      })}
      {more > 0 && (
        <li>
          <Link
            to="/library"
            search={{ reading: "reading" }}
            aria-label={t("more", { count: more })}
            className={buttonVariants({ variant: "glass", size: "small" })}
          >
            +{more}
          </Link>
        </li>
      )}
    </ul>
  );
}
