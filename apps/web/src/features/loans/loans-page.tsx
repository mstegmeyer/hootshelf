import {
  daysBetween,
  formatPath,
  fromIsoDate,
  isOverdue,
  isSameDay,
  todayIso,
} from "@hootshelf/core";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronRight, Plus } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { PageHeader } from "../../components/shell/page-header";
import { ActionReason } from "../../components/ui/action-button";
import { Button, buttonVariants } from "../../components/ui/button";
import { controlBeside, HeldRow } from "../../components/ui/held-row";
import { LoadMore } from "../../components/ui/load-more";
import { cn } from "../../lib/cn";
import { useDocumentTitle } from "../../lib/document-title";
import { useFormat } from "../../lib/format";
import { BookCover } from "../books/book-cover";
import { StatusLine } from "../books/status-line";
import { PeopleCard } from "../contacts/people-card";
import { byPlace, withKept } from "./kept-loans";
import { LendBookDialog } from "./lend-dialog";
import { heldLoan, LoanMenu } from "./loan-dialogs";
import { type Loan, type LoanList, loansQuery } from "./queries";
import { ReturnButton, useReturn } from "./return-button";

const useLoans = (list: LoanList) => useInfiniteQuery(loansQuery(list));
type LoansResult = ReturnType<typeof useLoans>;

const loansOf = (query: LoansResult) =>
  query.data?.pages.flatMap((page) => page.items) ?? [];
const totalOf = (query: LoansResult) => query.data?.pages[0]?.total ?? 0;

/** How late a click on "Undo" can come and still be meant for it. */
const lateClickMs = 500;

/** The loans just marked returned, which keep their row while "Undo" is on offer. */
function useKept() {
  const [loans, setLoans] = useState<Loan[]>([]);
  const [justGone, setJustGone] = useState<Loan[]>([]);
  return {
    loans,
    has: ({ id }: Loan) => loans.some((loan) => loan.id === id),
    keep: (loan: Loan) =>
      setLoans((loans) =>
        loans.some(({ id }) => id === loan.id) ? loans : [...loans, loan],
      ),
    letGo: ({ id }: Loan) =>
      setLoans((loans) => loans.filter((loan) => loan.id !== id)),
    rowHasGone: (gone: Loan) => {
      setJustGone((loans) => [...loans, gone]);
      setTimeout(
        () => setJustGone((loans) => loans.filter((loan) => loan !== gone)),
        lateClickMs,
      );
    },
    /** Whether this loan's row has just moved up, maybe under the pointer. */
    hasMoved: (loan: Loan) =>
      justGone.some(
        (gone) =>
          gone.direction === loan.direction &&
          byPlace(todayIso())(gone, loan) < 0,
      ),
  };
}
type Kept = ReturnType<typeof useKept>;

/** Opens the add dialog of the Library for a book someone lent us. */
const addBorrowed = {
  to: "/library",
  search: { add: true, own: "borrowed" },
} as const;

export function LoansPage() {
  const { t } = useTranslation("loans");
  useDocumentTitle(t("title"));
  const lent = useLoans("lent");
  const borrowed = useLoans("borrowed");
  const returned = useLoans("returned");
  const [showReturned, setShowReturned] = useState(false);
  const kept = useKept();

  const summary = [
    t("summary.lent", { count: totalOf(lent) }),
    t("summary.borrowed", { count: totalOf(borrowed) }),
  ].join(" · ");

  return (
    <>
      <PageHeader
        title={t("title")}
        subtitle={summary}
        subtitlePending={!lent.isSuccess || !borrowed.isSuccess}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link
              {...addBorrowed}
              className={cn(
                buttonVariants({ variant: "secondary" }),
                "hidden md:inline-flex",
              )}
            >
              {t("addBorrowed")}
            </Link>
            <LendBookDialog
              trigger={
                <Button
                  aria-label={t("lendBook")}
                  className="max-md:size-11 max-md:justify-end max-md:bg-transparent max-md:p-0 max-md:text-accent max-md:hover:bg-transparent"
                >
                  <Plus aria-hidden size={26} className="md:hidden" />
                  <span className="hidden md:inline">{t("lendBook")}</span>
                </Button>
              }
            />
          </div>
        }
      />

      <div className="flex flex-wrap items-start gap-3 md:gap-8">
        {/* The basis is wider than the 832 px from which the tables show, so
            the People card wraps below them until they have room to spare
            beside it (from about 1565 px). */}
        <div className="flex min-w-0 flex-[999_1_960px] flex-col gap-3 md:gap-8">
          <Section
            list="lent"
            title={t("sections.lent")}
            query={lent}
            kept={kept}
          />
          <Section
            list="borrowed"
            title={t("sections.borrowed")}
            query={borrowed}
            kept={kept}
            action={
              <Link
                {...addBorrowed}
                className="flex h-11 items-center pl-4 font-semibold text-sm md:hidden"
              >
                {t("add")}
              </Link>
            }
          />
          <button
            type="button"
            aria-expanded={showReturned}
            onClick={() => setShowReturned(!showReturned)}
            className="flex h-12 cursor-pointer items-center justify-between rounded-xl border border-border bg-surface px-3.5 font-medium text-[15px] md:hidden"
          >
            {t("showReturned")}
            <ChevronRight
              aria-hidden
              size={18}
              className={cn(
                "text-ink-muted transition-transform duration-(--d-snap) ease-snap",
                showReturned && "rotate-90",
              )}
            />
          </button>
          <Section
            list="returned"
            title={t("sections.returned")}
            query={returned}
            kept={kept}
            className={cn(!showReturned && "max-md:hidden")}
          />
        </div>
        <PeopleCard />
      </div>
    </>
  );
}

function Section({
  list,
  title,
  query,
  kept,
  action,
  className,
}: {
  list: LoanList;
  title: string;
  query: LoansResult;
  kept: Kept;
  action?: ReactNode;
  className?: string;
}) {
  const { t } = useTranslation("loans");
  const loans = withKept(list, loansOf(query), kept.loans, todayIso());
  const headingId = `loans-${list}`;

  return (
    <section
      aria-labelledby={headingId}
      className={cn("@container flex flex-col gap-2 md:gap-3", className)}
    >
      <div className="flex items-center justify-between gap-3">
        <h2
          id={headingId}
          className="font-semibold text-ink-muted text-xs uppercase leading-[18px] tracking-[0.06em] md:font-serif md:text-ink md:text-xl md:normal-case md:leading-[26px] md:tracking-normal"
        >
          {title}
          {list !== "returned" && query.isSuccess && (
            <span className="md:hidden"> · {totalOf(query)}</span>
          )}
        </h2>
        {action}
      </div>
      {query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} />
      ) : query.isSuccess && loans.length === 0 ? (
        <p className="rounded-xl border border-border border-dashed bg-surface px-4 py-5 text-center text-ink-muted text-sm">
          {t(`empty.${list}`)}
        </p>
      ) : (
        <>
          <LoanTable list={list} loans={loans} kept={kept} />
          <LoanCards list={list} loans={loans} kept={kept} />
        </>
      )}
      <LoadMore list={query}>{t("loadMore")}</LoadMore>
    </section>
  );
}

function useLoanText() {
  const { t } = useTranslation(["loans", "books"]);
  const format = useFormat();
  const date = (day: string) => format.date(fromIsoDate(day));
  return {
    date,
    since: (loan: Loan) => {
      const days = daysBetween(loan.startedOn, todayIso());
      return days === 0 ? t("today") : t("days", { count: days });
    },
    /** A loan returned the day it was lent shows one date. */
    period: (loan: Loan) =>
      isSameDay(loan.startedOn, loan.endedOn ?? "")
        ? date(loan.startedOn)
        : t("period", {
            start: date(loan.startedOn),
            end: date(loan.endedOn ?? ""),
          }),
    days: (loan: Loan) =>
      isSameDay(loan.startedOn, loan.endedOn ?? "")
        ? t("sameDay")
        : daysBetween(loan.startedOn, loan.endedOn ?? todayIso()),
    who: (loan: Loan) =>
      loan.direction === "lent"
        ? t("lentToName", { name: loan.contact.name })
        : t("borrowedFromName", { name: loan.contact.name }),
    byline: (loan: Loan) =>
      [
        loan.book.authors.join(", "),
        loan.copy?.format && t(`books:copies.formats.${loan.copy.format}`),
      ]
        .filter(Boolean)
        .join(" · "),
    place: (loan: Loan) =>
      loan.copy?.locationPath.length
        ? formatPath(loan.copy.locationPath)
        : t("noLocation"),
  };
}

/**
 * The day an open loan should end by, if it has one. An overdue loan stands
 * out, as a reminder to ask for the book back or to give it back.
 */
function Due({ loan }: { loan: Loan }) {
  const { t } = useTranslation("loans");
  const text = useLoanText();
  if (!loan.dueOn) return null;
  const date = text.date(loan.dueOn);
  return isOverdue(loan, todayIso()) ? (
    <span className="font-semibold text-danger">{t("overdue", { date })}</span>
  ) : (
    t("dueOn", { date })
  );
}

function Cover({ loan, className }: { loan: Loan; className: string }) {
  return (
    <BookCover
      id={loan.book.id}
      title={loan.book.title}
      authors={loan.book.authors}
      imageUrl={loan.book.thumbnailUrl}
      size="spine"
      className={className}
    />
  );
}

function BookTitle({ loan, className }: { loan: Loan; className?: string }) {
  return (
    <Link
      to="/books/$bookId"
      params={{ bookId: loan.book.id }}
      className={cn(
        "font-semibold text-ink [overflow-wrap:anywhere] no-underline hover:underline",
        className,
      )}
    >
      {loan.book.title}
    </Link>
  );
}

/** The return of the loan in a row, which goes when that cannot be undone any more. */
function useReturnFromRow(loan: Loan, kept: Kept) {
  const place = useRef<HTMLDivElement>(null);
  const action = useReturn({
    loanId: async () => loan.id,
    onReturned: () => kept.keep(loan),
    onOver: () => {
      const row = place.current?.closest("li, tr");
      if (!row) {
        kept.letGo(loan);
        return;
      }
      const hadFocus = row.contains(document.activeElement);
      const beside = hadFocus ? controlBeside(row) : undefined;
      flushSync(() => kept.letGo(loan));
      // After an undo the row stays.
      if (row.isConnected) return;
      kept.rowHasGone(loan);
      beside?.focus({ preventScroll: true });
    },
  });
  return { action, place };
}

// The lists are tables from 832 px of their own width, which the lent table
// needs in German and Dutch, and rows below that.
// Narrower gaps between the columns than at the table's edges keep that width
// small.
const cell = "px-3 py-2.5 first:pl-4 last:pr-4";
/** A name without a space to break at wraps instead of widening the table. */
const name = "max-w-48 break-words";
const th = cn(
  cell,
  "text-left font-semibold text-ink-muted text-xs leading-[18px]",
);
const td = cell;

type LoanListProps = { list: LoanList; loans: Loan[]; kept: Kept };

function LoanTable({ list, loans, kept }: LoanListProps) {
  const { t } = useTranslation("loans");
  if (loans.length === 0) return null;

  return (
    <div className="@min-[832px]:block hidden overflow-x-auto rounded-xl border border-border bg-surface">
      <table
        className={cn(
          "w-full border-collapse text-sm leading-5",
          list === "lent" ? "min-w-[680px]" : "min-w-[560px]",
        )}
      >
        <thead>
          <tr>
            <th scope="col" className={th}>
              {t("columns.book")}
            </th>
            <th scope="col" className={th}>
              {list === "lent"
                ? t("columns.lentTo")
                : list === "borrowed"
                  ? t("columns.borrowedFrom")
                  : t("columns.loan")}
            </th>
            <th scope="col" className={th}>
              {list === "returned" ? t("columns.period") : t("columns.since")}
            </th>
            {list === "lent" && (
              <th scope="col" className={th}>
                {t("columns.goesBackTo")}
              </th>
            )}
            {list === "returned" && (
              <th scope="col" className={cn(th, "text-right")}>
                {t("columns.days")}
              </th>
            )}
            <th scope="col" className={th}>
              <span className="sr-only">{t("columns.actions")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {loans.map((loan) => (
            <LoanTableRow key={loan.id} list={list} loan={loan} kept={kept} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

type LoanRowProps = { list: LoanList; loan: Loan; kept: Kept };

function LoanTableRow({ list, loan, kept }: LoanRowProps) {
  const { t } = useTranslation("loans");
  const text = useLoanText();
  const { action, place } = useReturnFromRow(loan, kept);

  return (
    <HeldRow
      as="tr"
      held={heldLoan(loan)}
      label={t("deleted", { title: loan.book.title })}
      className="border-border border-t"
      slimClassName="px-4 py-1"
    >
      <td className={td}>
        <div className="flex items-center gap-3">
          {list !== "returned" && <Cover loan={loan} className="h-12 w-8" />}
          <div className="min-w-0">
            <BookTitle loan={loan} />
            <div className="text-[13px] text-ink-muted leading-[18px]">
              {text.byline(loan)}
            </div>
          </div>
        </div>
      </td>
      <td className={cn(td, name)}>
        {list === "returned" ? text.who(loan) : loan.contact.name}
      </td>
      <td className={cn(td, "whitespace-nowrap")}>
        {list === "returned" ? (
          text.period(loan)
        ) : (
          <>
            <div>{text.date(loan.startedOn)}</div>
            <div className="text-[13px] text-ink-muted leading-[18px]">
              {text.since(loan)}
            </div>
            {loan.dueOn && (
              <div className="text-[13px] text-ink-muted leading-[18px]">
                <Due loan={loan} />
              </div>
            )}
          </>
        )}
      </td>
      {list === "lent" && <td className={cn(td, name)}>{text.place(loan)}</td>}
      {list === "returned" && (
        <td className={cn(td, "text-right tabular-nums")}>{text.days(loan)}</td>
      )}
      <td className={td}>
        <div ref={place} className="flex items-center justify-end gap-1">
          {list !== "returned" && (
            <ReturnButton
              action={action}
              book={loan.book.title}
              className={cn(
                "h-9 px-3.5",
                kept.hasMoved(loan) && "pointer-events-none",
              )}
            />
          )}
          <LoanMenu loan={loan} disabled={kept.has(loan)} />
        </div>
        {/* Without a say in how wide the column is. */}
        <div className="w-0 min-w-full pt-1 text-right empty:hidden">
          <ActionReason action={action} />
        </div>
      </td>
    </HeldRow>
  );
}

function LoanCards({ list, loans, kept }: LoanListProps) {
  if (loans.length === 0) return null;
  return (
    <ul className="@min-[832px]:hidden rounded-xl border border-border bg-surface">
      {loans.map((loan) => (
        <LoanCard key={loan.id} list={list} loan={loan} kept={kept} />
      ))}
    </ul>
  );
}

function LoanCard({ list, loan, kept }: LoanRowProps) {
  const { t } = useTranslation("loans");
  const text = useLoanText();
  const { action, place } = useReturnFromRow(loan, kept);

  const note =
    list === "returned" ? (
      <>
        {loan.direction === "lent" ? (
          <StatusLine icon="lent" label={text.who(loan)}>
            {loan.contact.name}
          </StatusLine>
        ) : (
          text.who(loan)
        )}
        {` · ${text.period(loan)}`}
        {isSameDay(loan.startedOn, loan.endedOn ?? "") && ` · ${t("sameDay")}`}
      </>
    ) : (
      <>
        {list === "lent"
          ? loan.contact.name
          : t("fromName", { name: loan.contact.name })}
        {" · "}
        {text.since(loan)}
      </>
    );

  return (
    <HeldRow
      held={heldLoan(loan)}
      label={t("deleted", { title: loan.book.title })}
      className="border-border border-t py-2.5 pr-1.5 pl-3.5 first:border-t-0"
    >
      {/* The button goes under the text where it would leave that no room, and
          with large letters it gets the whole width. */}
      <div
        ref={place}
        className="grid @min-[35rem]:grid-cols-[auto_minmax(0,1fr)_auto_auto] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5"
      >
        <Cover loan={loan} className="h-[54px] w-9" />
        <div className="flex flex-col gap-0.5">
          <BookTitle loan={loan} className="truncate text-[15px] leading-5" />
          <span className="truncate text-[13px] text-ink-muted leading-[18px]">
            {note}
          </span>
          {list !== "returned" && loan.dueOn && (
            <span className="text-[13px] text-ink-muted leading-[18px]">
              <Due loan={loan} />
            </span>
          )}
        </div>
        {list !== "returned" && (
          <ReturnButton
            action={action}
            book={loan.book.title}
            className={cn(
              "@min-[35rem]:col-span-1 @xs:col-span-2 col-span-full @min-[35rem]:col-start-3 @xs:col-start-2 row-start-2 @min-[35rem]:row-start-1 h-11 justify-self-start wrap-anywhere rounded-[10px] px-3",
              kept.hasMoved(loan) && "pointer-events-none",
            )}
          />
        )}
        <div className="-col-end-1 row-start-1">
          <LoanMenu loan={loan} disabled={kept.has(loan)} />
        </div>
        <div className="@xs:col-start-2 -col-end-1 col-start-1 empty:hidden @min-[35rem]:text-right">
          <ActionReason action={action} />
        </div>
      </div>
    </HeldRow>
  );
}
