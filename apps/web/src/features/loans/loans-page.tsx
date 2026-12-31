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
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { PageHeader } from "../../components/shell/page-header";
import { Button, buttonVariants } from "../../components/ui/button";
import { HeldRow } from "../../components/ui/held-row";
import { LoadMore } from "../../components/ui/load-more";
import { cn } from "../../lib/cn";
import { useDocumentTitle } from "../../lib/document-title";
import { useFormat } from "../../lib/format";
import { BookCover } from "../books/book-cover";
import { StatusLine } from "../books/status-line";
import { PeopleCard } from "../contacts/people-card";
import { LendBookDialog } from "./lend-dialog";
import { heldLoan, LoanMenu, ReturnDialog } from "./loan-dialogs";
import { type Loan, type LoanList, loansQuery } from "./queries";

const useLoans = (list: LoanList) => useInfiniteQuery(loansQuery(list));
type LoansResult = ReturnType<typeof useLoans>;

const loansOf = (query: LoansResult) =>
  query.data?.pages.flatMap((page) => page.items) ?? [];
const totalOf = (query: LoansResult) => query.data?.pages[0]?.total ?? 0;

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
          <Section list="lent" title={t("sections.lent")} query={lent} />
          <Section
            list="borrowed"
            title={t("sections.borrowed")}
            query={borrowed}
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
                "text-ink-muted transition-transform",
                showReturned && "rotate-90",
              )}
            />
          </button>
          <Section
            list="returned"
            title={t("sections.returned")}
            query={returned}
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
  action,
  className,
}: {
  list: LoanList;
  title: string;
  query: LoansResult;
  action?: ReactNode;
  className?: string;
}) {
  const { t } = useTranslation("loans");
  const loans = loansOf(query);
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
          <LoanTable list={list} loans={loans} />
          <LoanCards list={list} loans={loans} />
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

function MarkReturned({
  loan,
  label,
  className,
}: {
  loan: Loan;
  label: string;
  className: string;
}) {
  const { t } = useTranslation("loans");
  const text = useLoanText();
  return (
    <ReturnDialog
      loanId={async () => loan.id}
      startedOn={loan.startedOn}
      book={loan.book.title}
      who={text.who(loan)}
      trigger={
        <Button
          variant="secondary"
          aria-label={t("returnedFor", { title: loan.book.title })}
          className={cn("whitespace-nowrap", className)}
        >
          {label}
        </Button>
      }
    />
  );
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

function LoanTable({ list, loans }: { list: LoanList; loans: Loan[] }) {
  const { t } = useTranslation("loans");
  const text = useLoanText();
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
            <HeldRow
              key={loan.id}
              as="tr"
              held={heldLoan(loan)}
              label={t("deleted", { title: loan.book.title })}
              className="border-border border-t"
              slimClassName="px-4 py-1"
            >
              <td className={td}>
                <div className="flex items-center gap-3">
                  {list !== "returned" && (
                    <Cover loan={loan} className="h-12 w-8" />
                  )}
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
              {list === "lent" && (
                <td className={cn(td, name)}>{text.place(loan)}</td>
              )}
              {list === "returned" && (
                <td className={cn(td, "text-right tabular-nums")}>
                  {text.days(loan)}
                </td>
              )}
              <td className={td}>
                <div className="flex items-center justify-end gap-1">
                  {list !== "returned" && (
                    <MarkReturned
                      loan={loan}
                      label={t("markReturned")}
                      className="h-9 px-3.5"
                    />
                  )}
                  <LoanMenu loan={loan} />
                </div>
              </td>
            </HeldRow>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function LoanCards({ list, loans }: { list: LoanList; loans: Loan[] }) {
  const { t } = useTranslation("loans");
  const text = useLoanText();
  if (loans.length === 0) return null;

  const note = (loan: Loan) =>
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
    <ul className="@min-[832px]:hidden rounded-xl border border-border bg-surface">
      {loans.map((loan) => (
        <HeldRow
          key={loan.id}
          held={heldLoan(loan)}
          label={t("deleted", { title: loan.book.title })}
          className="flex items-center gap-3 border-border border-t py-2.5 pr-1.5 pl-3.5 first:border-t-0"
        >
          <Cover loan={loan} className="h-[54px] w-9" />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <BookTitle loan={loan} className="truncate text-[15px] leading-5" />
            <span className="truncate text-[13px] text-ink-muted leading-[18px]">
              {note(loan)}
            </span>
            {list !== "returned" && loan.dueOn && (
              <span className="text-[13px] text-ink-muted leading-[18px]">
                <Due loan={loan} />
              </span>
            )}
          </div>
          {list !== "returned" && (
            <MarkReturned
              loan={loan}
              label={t("returnedShort")}
              className="h-11 rounded-[10px] px-3"
            />
          )}
          <LoanMenu loan={loan} />
        </HeldRow>
      ))}
    </ul>
  );
}
