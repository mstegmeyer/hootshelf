import { daysBetween, formatPath, isOverdue } from "@hootshelf/core";
import { Link } from "@tanstack/react-router";
import { Check, Undo2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ActionReason } from "../../components/ui/action-button";
import { HeldRow } from "../../components/ui/held-row";
import { cn } from "../../lib/cn";
import { useToday } from "../../lib/use-today";
import { BookCover } from "../books/book-cover";
import { heldLoan } from "../loans/loan-dialogs";
import { LoanMore, type OpenLoan, useShortDay } from "../loans/loan-sheet";
import type { Loan } from "../loans/queries";
import { ReturnButton } from "../loans/return-button";
import { type Kept, useReturnFromRow } from "../loans/use-kept";
import { whichCopy } from "./by-person";

/**
 * The facts of an open loan under its title, or where the book belongs once it
 * is back. The button says which way it goes.
 */
function Facts({ loan, isBack }: { loan: Loan; isBack: boolean }) {
  const { t } = useTranslation(["people", "loans"]);
  const shortDay = useShortDay();
  const today = useToday();
  const { copy, dueOn, startedOn } = loan;
  const isLent = loan.direction === "lent";
  const look = "text-ink-muted text-sm leading-[19px] [overflow-wrap:anywhere]";
  if (isBack) {
    return (
      <p className={look}>
        {!isLent
          ? t("card.hasItAgain", { name: loan.contact.name })
          : copy?.locationPath.length
            ? t("card.itsPlace", { place: formatPath(copy.locationPath) })
            : t("card.noPlace")}
      </p>
    );
  }
  const isLate = isOverdue(loan, today);
  const others = [
    startedOn === today
      ? t("card.sinceToday")
      : t("loans:card.since", { date: shortDay(startedOn) }),
    dueOn &&
      !isLate &&
      t(isLent ? "loans:card.dueBack" : "loans:card.goesBack", {
        date: shortDay(dueOn),
      }),
    loan.note,
  ].filter(Boolean);
  return (
    <p className={look}>
      {isLate && dueOn && (
        <>
          <span className="font-semibold text-danger">
            {t("card.late", { count: daysBetween(dueOn, today) })}
          </span>
          {" · "}
        </>
      )}
      {others.join(" · ")}
    </p>
  );
}

/**
 * An open loan in the card of its person. The list has to show the loans that
 * are `kept` with its own, so that one marked returned stays while "Undo" is on
 * offer. In a narrow list the button stands under the facts.
 */
export function LoanRow({
  loan,
  among,
  kept,
  onOpen,
}: {
  loan: Loan;
  /** The loans of the list: a title that occurs twice says which copy it is. */
  among: readonly Loan[];
  kept: Kept;
  onOpen: OpenLoan;
}) {
  const { t } = useTranslation(["loans", "books"]);
  const { action, place } = useReturnFromRow(loan, kept);
  const { book } = loan;
  const which = whichCopy(loan, among, (format) =>
    t(`books:copies.formats.${format}`),
  );
  const title = which ? `${book.title} (${which})` : book.title;
  const isLent = loan.direction === "lent";
  const Icon = isLent ? Undo2 : Check;
  const toBook = { to: "/books/$bookId", params: { bookId: book.id } } as const;

  return (
    <HeldRow
      held={heldLoan(loan)}
      label={t("deleted", { title })}
      className="mx-4 border-border not-first:border-t py-2.5"
    >
      <div
        {...place}
        className="grid @min-[38rem]:grid-cols-[auto_minmax(0,1fr)_auto_auto] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3"
      >
        {/* Before the cover, as the row's first control takes the focus. Three
            lines of it are no higher than the cover, so that "Undo" stays put
            when the facts get shorter. */}
        <div className="@max-[14rem]:col-span-2 @max-[14rem]:col-start-1 col-start-2 row-start-1 leading-5">
          <Link
            {...toBook}
            className="font-semibold text-ink no-underline [overflow-wrap:anywhere] hover:text-ink hover:underline"
          >
            {title}
          </Link>
          <Facts loan={loan} isBack={kept.has(loan)} />
          <ActionReason action={action} />
        </div>
        <Link
          {...toBook}
          tabIndex={-1}
          aria-hidden
          className="@max-[14rem]:hidden col-start-1 row-start-1"
        >
          <BookCover
            id={book.id}
            title={book.title}
            authors={book.authors}
            imageUrl={book.thumbnailUrl}
            size="small"
            className="h-[60px] w-10"
          />
        </Link>
        <div className="@min-[38rem]:col-span-1 col-span-2 @min-[38rem]:col-start-3 col-start-2 @min-[38rem]:row-start-1 row-start-2 @min-[38rem]:pt-0 pt-2">
          <ReturnButton
            action={action}
            book={title}
            word={t(isLent ? "itsBack" : "givenBack")}
            icon={<Icon aria-hidden size={18} />}
            className={cn(
              "wrap-anywhere touch:h-auto touch:min-h-11",
              kept.hasMoved(loan) && "pointer-events-none",
            )}
          />
        </div>
        <div className="@min-[38rem]:col-start-4 col-start-3 row-start-1">
          <LoanMore
            loan={loan}
            name={title}
            disabled={kept.has(loan)}
            onOpen={onOpen}
          />
        </div>
      </div>
    </HeldRow>
  );
}
