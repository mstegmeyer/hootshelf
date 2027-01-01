import { daysBetween, fromIsoDate, isSameDay } from "@hootshelf/core";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { HeldRow } from "../../components/ui/held-row";
import { useFormat } from "../../lib/format";
import { BookCover } from "../books/book-cover";
import {
  LoanChips,
  LoanField,
  LoanMenu,
  useLoanDetails,
} from "../loans/loan-details";
import { heldLoan } from "../loans/loan-dialogs";
import type { Loan } from "../loans/queries";
import { whichCopy } from "./by-person";
import { personPage } from "./links";

/** The days from the start of a loan to its end, once where they are the same. */
export function useLoanPeriod() {
  const { t } = useTranslation("loans");
  const format = useFormat();
  const day = (iso: string) => format.date(fromIsoDate(iso));
  return ({ startedOn, endedOn }: Loan) =>
    isSameDay(startedOn, endedOn ?? startedOn)
      ? day(startedOn)
      : t("period", { start: day(startedOn), end: day(endedOn ?? startedOn) });
}

/** Who a loan was with, the name as a link to their page. */
export function LoanPerson({ loan }: { loan: Loan }) {
  const { t } = useTranslation("loans");
  return (
    <Link
      {...personPage(loan.contact.id)}
      className="text-ink underline decoration-border underline-offset-2 hover:text-ink hover:decoration-current"
    >
      {t(loan.direction === "lent" ? "lentToName" : "borrowedFromName", {
        name: loan.contact.name,
      })}
    </Link>
  );
}

/** A loan that came back, which can still be corrected or deleted. */
export function ReturnedRow({
  loan,
  among,
  showPerson,
}: {
  loan: Loan;
  /** The loans of the list, to tell two of one book and person apart. */
  among: readonly Loan[];
  /** Where the list is not about one person. */
  showPerson?: boolean;
}) {
  const { t } = useTranslation(["loans", "books"]);
  const period = useLoanPeriod();
  const { book, startedOn, endedOn } = loan;
  const days = daysBetween(startedOn, endedOn ?? startedOn);
  const twins = among.filter(
    (other) =>
      other.id !== loan.id &&
      other.book.title === book.title &&
      other.contact.id === loan.contact.id,
  );
  // The copy, or else the days, where either tells them apart.
  const which =
    whichCopy(loan, [loan, ...twins], (format) =>
      t(`books:copies.formats.${format}`),
    ) ??
    (twins.some((other) => period(other) !== period(loan))
      ? period(loan)
      : undefined);
  const details = useLoanDetails(
    loan,
    which ? `${book.title} (${which})` : book.title,
  );
  return (
    <HeldRow
      held={heldLoan(loan)}
      label={t("deleted", { title: book.title })}
      className="border-border border-t py-2.5"
    >
      <div className="flex items-center gap-3">
        <BookCover
          id={book.id}
          title={book.title}
          authors={book.authors}
          imageUrl={book.thumbnailUrl}
          size="spine"
          className="h-[54px] w-9 shrink-0"
        />
        <div className="min-w-0 flex-1 text-[13px] text-ink-muted leading-[18px] [overflow-wrap:anywhere]">
          <Link
            to="/books/$bookId"
            params={{ bookId: book.id }}
            className="block font-semibold text-[15px] text-ink leading-5 no-underline hover:text-ink hover:underline"
          >
            {book.title}
          </Link>
          {showPerson ? (
            <p>
              <LoanPerson loan={loan} />
            </p>
          ) : (
            // One person's page: that it was lent to them goes without saying.
            loan.direction === "borrowed" && (
              <p>{t("borrowedFromName", { name: loan.contact.name })}</p>
            )
          )}
          <p>
            {period(loan)} ·{" "}
            {days === 0 ? t("sameDay") : t("days", { count: days })}
          </p>
          <LoanChips details={details} />
        </div>
        <LoanMenu details={details} />
      </div>
      <div className="pt-2 empty:hidden">
        <LoanField details={details} />
      </div>
    </HeldRow>
  );
}
