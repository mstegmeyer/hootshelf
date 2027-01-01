import { isOverdue } from "@hootshelf/core";
import {
  type UseQueryResult,
  useQueries,
  useQuery,
} from "@tanstack/react-query";
import { Link, useLocation } from "@tanstack/react-router";
import { HandHelping } from "lucide-react";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../../components/shell/page-header";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/cn";
import { useDocumentTitle } from "../../lib/document-title";
import { useHeld, useHeldDeletions } from "../../lib/held";
import { useToday } from "../../lib/use-today";
import { BookCover } from "../books/book-cover";
import { heldBook } from "../books/removal";
import { contactsQuery } from "../contacts/queries";
import { withKept } from "../loans/kept-loans";
import { LendBookDialog } from "../loans/lend-dialog";
import { heldLoan } from "../loans/loan-dialogs";
import { type Loan, openLoansQuery } from "../loans/queries";
import { type Kept, useKept } from "../loans/use-kept";
import { currentQuery, householdCurrentQuery } from "../reading/queries";
import { membersQuery } from "../statistics/queries";
import { householdWishlistsQuery } from "../wishlist/queries";
import { AtHome } from "./at-home";
import { Avatar } from "./avatar";
import { loansByPerson, type PersonLoans } from "./by-person";
import { memberWishes, personPage } from "./links";
import { LoanRow } from "./loan-row";
import { Section, SectionError } from "./section";

/** How many people with books show before "Show all". */
const shownAtFirst = 10;

/** Whether the first answer is still to come. After a failure that can take long. */
const isAwaited = (query: UseQueryResult<unknown>) =>
  query.isLoading && query.failureCount === 0;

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
  const areWishesAwaited = isAwaited(useQuery(householdWishlistsQuery));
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
          <LendBookDialog
            trigger={
              <Button>
                <HandHelping aria-hidden size={18} />
                {t("loans:lendBook")}
              </Button>
            }
          />
        }
      />
      <div className="flex flex-col gap-10">
        <Away away={away} kept={kept} />
        <AtHome hidden={!showsHome} />
        <Wishes hidden={!showsWishes} />
        <NothingOfYours hidden={!showsOthers} people={away.people} />
      </div>
    </>
  );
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
  return {
    queries: [lent, borrowed],
    people: loansByPerson(
      withKept("lent", lentLoans, kept.loans, today),
      withKept("borrowed", borrowedLoans, kept.loans, today),
      today,
    ),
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
          {[...lent, ...borrowed].map((loan) => (
            <LoanRow key={loan.id} loan={loan} kept={kept} />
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

function Wishes({ hidden }: { hidden: boolean }) {
  const { t } = useTranslation(["people", "wishlist"]);
  const { data: members } = useQuery(membersQuery);
  const wishlists = useQuery(householdWishlistsQuery);
  const { has } = useHeld();
  const section = useRef<HTMLElement>(null);
  // The router looks for it before the sections above have let it show.
  const isLinked = useLocation({ select: ({ hash }) => hash === "wishes" });
  useLayoutEffect(() => {
    if (isLinked && !hidden) section.current?.scrollIntoView();
  }, [isLinked, hidden]);
  if (members?.length === 1) return null;

  const lists = (wishlists.data?.items ?? [])
    .map(({ user, wishes }) => ({
      user,
      books: wishes.flatMap(({ book }) => (has(heldBook(book.id)) ? [] : book)),
    }))
    .filter(({ books }) => books.length > 0);

  return (
    <Section ref={section} id="wishes" title={t("wishes")} hidden={hidden}>
      {wishlists.isLoadingError ? (
        <SectionError queries={[wishlists]} />
      ) : wishlists.data && lists.length === 0 ? (
        <p className="text-ink-muted">{t("wishlist:household.empty")}</p>
      ) : (
        <ul className="grid @min-[34rem]:grid-cols-2 @min-[52rem]:grid-cols-3 gap-x-9 gap-y-[30px]">
          {lists.map(({ user, books }) => (
            <li key={user.id}>
              <Link
                {...memberWishes(user.id)}
                className="group flex flex-col gap-3 rounded-card text-ink no-underline hover:text-ink"
              >
                <span className="[overflow-wrap:anywhere]">
                  <span className="font-semibold group-hover:underline">
                    {user.name}
                  </span>{" "}
                  <span className="text-ink-muted">
                    {t("wishlist:household.count", { count: books.length })}
                  </span>
                </span>
                <span className="grid grid-cols-[repeat(4,minmax(0,74px))] gap-2.5">
                  {books.slice(0, 4).map((book) => (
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
