import { isOverdue } from "@hootshelf/core";
import {
  type UseQueryResult,
  useInfiniteQuery,
  useQueries,
  useQuery,
} from "@tanstack/react-query";
import { Link, useLocation } from "@tanstack/react-router";
import { HandHelping } from "lucide-react";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../../components/shell/page-header";
import { Button, buttonVariants } from "../../components/ui/button";
import { cn } from "../../lib/cn";
import { useDocumentTitle } from "../../lib/document-title";
import { useHeld, useHeldDeletions } from "../../lib/held";
import { sessionQuery } from "../../lib/session";
import { useToday } from "../../lib/use-today";
import { BookCover } from "../books/book-cover";
import { heldBook } from "../books/removal";
import { contactsQuery } from "../contacts/queries";
import { withKept } from "../loans/kept-loans";
import { LendBookDialog } from "../loans/lend-dialog";
import { heldLoan } from "../loans/loan-dialogs";
import { type Loan, openLoansQuery } from "../loans/queries";
import { type Kept, useKept } from "../loans/use-kept";
import { useIsCleared } from "../reading/clear-status";
import {
  currentQuery,
  householdCurrentQuery,
  wantQuery,
} from "../reading/queries";
import { membersQuery } from "../statistics/queries";
import { householdWishlistsQuery } from "../wishlist/queries";
import { AtHome } from "./at-home";
import { Avatar } from "./avatar";
import { keepPlaces, loansByPerson, type PersonLoans } from "./by-person";
import { addBorrowed, memberWishes, personPage, returnedLoans } from "./links";
import { LoanRow } from "./loan-row";
import { Section, SectionError } from "./section";

/** How many people with books show before "Show all". */
const shownAtFirst = 10;

/** Whether the first answer is still to come. After a failure that can take long. */
const isAwaited = (
  query: Pick<UseQueryResult<unknown>, "isLoading" | "failureCount">,
) => query.isLoading && query.failureCount === 0;

const isOneAwaited = (queries: UseQueryResult<unknown>[]) =>
  queries.some(isAwaited);

/** Whether it has been so once: what has shown must not go for a new try. */
function useOnce(isSo: boolean) {
  const [was, setWas] = useState(isSo);
  if (isSo && !was) setWas(true);
  return isSo || was;
}

export function PeoplePage() {
  const { t } = useTranslation(["people", "loans"]);
  useDocumentTitle(t("title"));
  const kept = useKept();
  const away = useAway(kept);
  const isHomeAwaited = useQueries({
    queries: [membersQuery, currentQuery, householdCurrentQuery],
    combine: isOneAwaited,
  });
  const wishlists = useQuery(householdWishlistsQuery);
  const ownWishes = useInfiniteQuery(wantQuery("wishlist"));
  const areWishesAwaited = isAwaited(wishlists) || isAwaited(ownWishes);
  // What comes in above would push the rest away from under a finger, so each
  // section waits for those above it.
  const showsHome = useOnce(!isOneAwaited(away.queries));
  const showsWishes = useOnce(showsHome && !isHomeAwaited);
  const showsOthers = useOnce(showsWishes && !areWishesAwaited);

  return (
    <>
      <PageHeader
        title={t("title")}
        actions={
          <div className="flex flex-wrap gap-2">
            <LendBookDialog
              trigger={
                <Button>
                  <HandHelping aria-hidden size={18} />
                  {t("loans:lendBook")}
                </Button>
              }
            />
            <Link
              {...addBorrowed}
              className={buttonVariants({ variant: "secondary" })}
            >
              {t("addBorrowed")}
            </Link>
          </div>
        }
      />
      <div className="flex flex-col gap-10">
        <Away away={away} kept={kept} />
        <AtHome hidden={!showsHome} />
        <Wishes hidden={!showsWishes} />
        <NothingOfYours hidden={!showsOthers} people={away.people} />
        <Link
          {...returnedLoans}
          hidden={!showsOthers}
          className="self-start font-semibold text-ink-muted text-sm hover:text-ink"
        >
          {t("returned.everything")}
        </Link>
      </div>
    </>
  );
}

/**
 * The people in the order they first came in: who has just brought a late book
 * back would otherwise move out of sight with the others, and the focus too.
 */
function useSteadyOrder(people: PersonLoans[], isUpToDate: boolean) {
  const [places, setPlaces] = useState<string[]>([]);
  const all = keepPlaces(
    places,
    people.map(({ person }) => person.id),
  );
  if (isUpToDate && all.length > places.length) setPlaces(all);
  const placeOf = ({ person }: PersonLoans) => all.indexOf(person.id);
  return [...people].sort((a, b) => placeOf(a) - placeOf(b));
}

/** Who has books of ours, or we of theirs, as the page shows them. */
function useAway(kept: Kept) {
  const lent = useQuery(openLoansQuery("lent"));
  const borrowed = useQuery(openLoansQuery("borrowed"));
  const today = useToday();
  const { has } = useHeld();
  const isHere = (loan: Loan) => !has(heldBook(loan.book.id));
  const isLate = (loan: Loan) => isOverdue(loan, today);
  const lentLoans = (lent.data ?? []).filter(isHere);
  const borrowedLoans = (borrowed.data ?? []).filter(isHere);
  const people = useSteadyOrder(
    loansByPerson(
      withKept("lent", lentLoans, kept.loans, today),
      withKept("borrowed", borrowedLoans, kept.loans, today),
      today,
    ),
    // Not by what is still there from the last visit.
    [lent, borrowed].every((query) => query.isSuccess && !query.isFetching),
  );
  return {
    queries: [lent, borrowed],
    people,
    overdue: [...lentLoans, ...borrowedLoans].filter(
      (loan) => isLate(loan) && !has(heldLoan(loan)) && !kept.has(loan),
    ).length,
    /** Returned by now, unless "Undo" takes that back. */
    keptOverdue: kept.loans.filter(isLate).length,
  };
}

function Away({
  away: { queries, people, overdue, keptOverdue },
  kept,
}: {
  away: ReturnType<typeof useAway>;
  kept: Kept;
}) {
  const { t } = useTranslation("people");
  const { subscribe, sending } = useHeldDeletions();
  const sent = useSyncExternalStore(subscribe, sending);
  const [showsAll, setShowsAll] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  // Their rows are away and come back only if the server refuses.
  const isGone = ({ lent, borrowed }: PersonLoans) =>
    [...lent, ...borrowed].every((loan) => sent.has(heldLoan(loan)));
  const gone = people.filter(isGone).length;
  const count = people.length - gone;

  const showAll = () => {
    flushSync(() => setShowsAll(true));
    list.current
      ?.querySelectorAll<HTMLElement>(":scope > li:not([hidden]) h3 a")
      [shownAtFirst]?.focus();
  };

  return (
    <Section
      title={t("away.title")}
      beside={
        overdue + keptOverdue > 0 && (
          // Keeps its room, which can be a line of its own, as long as a press
          // on "Undo" can bring the number back.
          <span
            className={cn(
              "whitespace-nowrap font-sans font-semibold text-danger text-sm leading-none tracking-normal",
              overdue === 0 && "invisible",
            )}
          >
            {t("away.overdue", { count: overdue || keptOverdue })}
          </span>
        )
      }
    >
      {queries.some((query) => query.isLoadingError) ? (
        <SectionError queries={queries} />
      ) : queries.some((query) => query.isPending) ? (
        <div aria-hidden>
          <PersonPlaceholder />
          <PersonPlaceholder />
          <PersonPlaceholder />
        </div>
      ) : (
        <>
          {count === 0 && <p className="text-ink-muted">{t("away.empty")}</p>}
          {people.length > 0 && (
            <ul ref={list}>
              {(showsAll ? people : people.slice(0, shownAtFirst + gone)).map(
                (one) => (
                  <PersonBlock
                    key={one.person.id}
                    {...one}
                    hidden={isGone(one)}
                    kept={kept}
                  />
                ),
              )}
            </ul>
          )}
          {!showsAll && count > shownAtFirst && (
            <Button
              variant="secondary"
              onClick={showAll}
              className="self-start"
            >
              {t("away.showAll", { count })}
            </Button>
          )}
        </>
      )}
    </Section>
  );
}

const blockGrid =
  "grid @min-[38rem]:grid-cols-[56px_minmax(0,1fr)] grid-cols-[46px_minmax(0,1fr)] @min-[38rem]:gap-x-5 gap-x-3.5 border-border border-t py-4";

function PersonBlock({
  person,
  lent,
  borrowed,
  hidden,
  kept,
}: PersonLoans & { hidden: boolean; kept: Kept }) {
  const loans = [...lent, ...borrowed];
  return (
    <li hidden={hidden} className={blockGrid}>
      <Avatar
        {...person}
        className="@min-[38rem]:size-14 @min-[38rem]:text-[21px]"
      />
      <div className="min-w-0">
        <h3 className="@min-[38rem]:max-w-[calc(100%-20rem)] font-[560] font-serif text-[21px] leading-7 [overflow-wrap:anywhere]">
          <Link
            {...personPage(person.id)}
            className="text-ink no-underline hover:text-ink hover:underline"
          >
            {person.name}
          </Link>
        </h3>
        {/* The name's line and the padding above the row. */}
        <ul className="[--name-line:calc(1.75rem+6px)]">
          {loans.map((loan) => (
            <LoanRow key={loan.id} loan={loan} among={loans} kept={kept} />
          ))}
        </ul>
      </div>
    </li>
  );
}

/** As high as somebody with one book. */
function PersonPlaceholder() {
  return (
    <div className={blockGrid}>
      <span className="@min-[38rem]:size-14 size-[46px] animate-pulse rounded-full bg-chip" />
      <div className="flex @min-[38rem]:h-[81px] h-[171px] flex-col gap-2">
        <span className="h-6 w-32 animate-pulse rounded bg-chip" />
        <span className="h-5 w-4/5 max-w-md animate-pulse rounded bg-chip" />
      </div>
    </div>
  );
}

/** What everybody in the household wishes for, oneself first. */
function useWishes() {
  const { t } = useTranslation("people");
  const { data: session } = useQuery(sessionQuery);
  const own = useInfiniteQuery(wantQuery("wishlist"));
  const others = useQuery(householdWishlistsQuery);
  const { has } = useHeld();
  const isCleared = useIsCleared();
  const isHere = ({ book }: { book: { id: string } }) =>
    !has(heldBook(book.id));
  const loaded = own.data?.pages.flatMap((page) => page.items) ?? [];
  const yours = loaded.filter(
    (item) => isHere(item) && !isCleared({ id: item.id, status: "want" }),
  );
  const lists = [
    {
      id: session?.user.id ?? "",
      name: t("home.you"),
      isYou: true,
      wishes: yours,
      // Only the first of them are loaded.
      count: (own.data?.pages[0]?.total ?? 0) - (loaded.length - yours.length),
    },
    ...(others.data?.items ?? []).map(({ user, wishes: all }) => {
      const wishes = all.filter(isHere);
      return { ...user, isYou: false, wishes, count: wishes.length };
    }),
  ].filter(({ count }) => count > 0);
  return { queries: [own, others], lists };
}

function Wishes({ hidden }: { hidden: boolean }) {
  const { t } = useTranslation(["people", "wishlist"]);
  const { data: members } = useQuery(membersQuery);
  const { queries, lists } = useWishes();
  const hasFailed = queries.some((query) => query.isLoadingError);
  // Nothing to miss for somebody alone at home.
  const isLeftOut = members?.length === 1 && lists.length === 0 && !hasFailed;
  const section = useRef<HTMLElement>(null);
  // The router looks for it before the sections above have let it show.
  const isLinked = useLocation({ select: ({ hash }) => hash === "wishes" });
  useLayoutEffect(() => {
    if (isLinked && !hidden && !isLeftOut) section.current?.scrollIntoView();
  }, [isLinked, hidden, isLeftOut]);
  if (isLeftOut) return null;

  return (
    <Section ref={section} id="wishes" title={t("wishes")} hidden={hidden}>
      {hasFailed ? (
        <SectionError queries={queries} />
      ) : queries.every((query) => query.data) && lists.length === 0 ? (
        <p className="text-ink-muted">{t("noWishes")}</p>
      ) : (
        <ul className="grid @min-[34rem]:grid-cols-2 @min-[52rem]:grid-cols-3 gap-x-9 gap-y-[30px]">
          {lists.map(({ id, name, wishes, count }) => (
            <li key={id}>
              <Link
                {...memberWishes(id)}
                className="group flex flex-col gap-3 rounded-card text-ink no-underline hover:text-ink"
              >
                <span className="[overflow-wrap:anywhere]">
                  <span className="font-semibold group-hover:underline">
                    {name}
                  </span>{" "}
                  <span className="text-ink-muted">
                    {t("wishlist:household.count", { count })}
                  </span>
                </span>
                <span className="grid grid-cols-[repeat(4,minmax(0,74px))] gap-2.5">
                  {wishes.slice(0, 4).map(({ book }) => (
                    <BookCover
                      key={book.id}
                      id={book.id}
                      title={book.title}
                      authors={book.authors}
                      imageUrl={book.thumbnailUrl}
                      size="small"
                      className="aspect-[2/3] h-auto w-auto"
                    />
                  ))}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/** The others that we lend to or borrow from, of whom nothing is open. */
function NothingOfYours({
  hidden,
  people,
}: {
  hidden: boolean;
  people: PersonLoans[];
}) {
  const { t } = useTranslation("people");
  const contacts = useQuery(contactsQuery);
  const { has } = useHeld();
  const isAbove = (id: string) => people.some(({ person }) => person.id === id);
  const others = (contacts.data ?? []).filter(
    ({ id, lent, borrowed }) =>
      lent + borrowed === 0 && !isAbove(id) && !has(`contact:${id}`),
  );
  if (!contacts.isLoadingError && others.length === 0) return null;

  return (
    <Section title={t("nothing")} hidden={hidden}>
      {contacts.isLoadingError ? (
        <SectionError queries={[contacts]} />
      ) : (
        <ul className="flex flex-wrap gap-2">
          {others.map(({ id, name }) => (
            <li key={id} className="max-w-full">
              <Link
                {...personPage(id)}
                className="flex min-h-9 items-center rounded-round bg-chip px-3.5 py-1 font-medium text-ink text-sm no-underline [overflow-wrap:anywhere] hover:bg-chip-hover hover:text-ink touch:min-h-11 touch:px-4 touch:text-[0.9375rem]"
              >
                {name}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
