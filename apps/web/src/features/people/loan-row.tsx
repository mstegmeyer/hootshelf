import {
  daysBetween,
  formatPath,
  fromIsoDate,
  isOverdue,
} from "@hootshelf/core";
import { Link } from "@tanstack/react-router";
import { Check, Undo2 } from "lucide-react";
import { Trans, useTranslation } from "react-i18next";
import { ActionReason } from "../../components/ui/action-button";
import { HeldRow } from "../../components/ui/held-row";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { useToday } from "../../lib/use-today";
import { BookCover } from "../books/book-cover";
import {
  LoanChips,
  LoanField,
  LoanMenu,
  RemindButton,
  remindsInRow,
  useLoanDetails,
} from "../loans/loan-details";
import { heldLoan } from "../loans/loan-dialogs";
import type { Loan } from "../loans/queries";
import { ReturnButton } from "../loans/return-button";
import { type Kept, useReturnFromRow } from "../loans/use-kept";
import { whichCopy } from "./by-person";

/** Which sentence says what there is to say about an open loan. */
function sentenceOf(loan: Loan, today: string) {
  const isNew = loan.startedOn === today;
  if (loan.direction === "lent") {
    if (isOverdue(loan, today)) return "has.overdue";
    return isNew ? "has.sinceToday" : "has.since";
  }
  if (isOverdue(loan, today)) return "lentUs.overdue";
  return isNew ? "lentUs.sinceToday" : "lentUs.since";
}

function Sentence({ loan, title }: { loan: Loan; title: string }) {
  const format = useFormat();
  const today = useToday();
  const day = (iso: string) => {
    const isThisYear = iso.slice(0, 4) === today.slice(0, 4);
    return (isThisYear ? format.dayMonth : format.date)(fromIsoDate(iso));
  };
  return (
    <Trans
      ns="people"
      i18nKey={sentenceOf(loan, today)}
      values={{
        title,
        date: day(loan.startedOn),
        due: loan.dueOn && day(loan.dueOn),
        count: loan.dueOn ? daysBetween(loan.dueOn, today) : 0,
      }}
      count={loan.dueOn ? daysBetween(loan.dueOn, today) : 0}
      components={{
        1: (
          <Link
            to="/books/$bookId"
            params={{ bookId: loan.book.id }}
            className="font-semibold text-ink no-underline hover:text-ink hover:underline"
          />
        ),
        2: <span className="font-semibold text-danger" />,
      }}
    />
  );
}

const placeLook =
  "text-[13px] text-ink-muted leading-4 [overflow-wrap:anywhere]";

/**
 * An open loan under the name of the person, as a sentence that goes on from
 * it: "Has Dune since October 18". The list has to show the loans that are
 * `kept` with its own, so that one marked returned stays while "Undo" is on
 * offer. In a wide list the first row's cover stands beside the name too, if
 * the list says in `--name-line` how high that is. In a narrow one the chips and
 * buttons take the room under an avatar as wide as `--beside-avatar`.
 */
export function LoanRow({
  loan,
  among,
  kept,
}: {
  loan: Loan;
  /** The loans of the list: a title that occurs twice says which copy it is. */
  among: readonly Loan[];
  kept: Kept;
}) {
  const { t } = useTranslation(["loans", "people", "books"]);
  const { action, place } = useReturnFromRow(loan, kept);
  const { book, copy } = loan;
  const which = whichCopy(loan, among, (format) =>
    t(`books:copies.formats.${format}`),
  );
  const title = which ? `${book.title} (${which})` : book.title;
  const details = useLoanDetails(loan, title);
  // Keeps its room once the book is marked returned, as the chips do.
  const remind = remindsInRow(loan, useToday());
  const isBack = loan.direction === "lent" && kept.has(loan);
  const itsPlace =
    isBack && copy?.locationPath.length
      ? t("people:itsPlace", { place: formatPath(copy.locationPath) })
      : undefined;
  const isLent = loan.direction === "lent";
  const Icon = isLent ? Undo2 : Check;
  const besideName =
    "@min-[38rem]:group-first/loan:-mt-(--name-line,0px) @min-[38rem]:group-first/loan:self-start";

  return (
    <HeldRow
      held={heldLoan(loan)}
      label={t("deleted", { title })}
      className="group/loan py-1.5"
    >
      {/* The menu stands beside the sentence on a phone, or the button would
          not have the room for its longest words. There the chips and the
          buttons have the whole width below, and the cover goes up. */}
      <div
        {...place}
        className="grid @min-[38rem]:grid-cols-[minmax(0,1fr)_auto_auto_auto] grid-cols-[auto_minmax(0,1fr)_auto] grid-rows-[auto_auto] items-start gap-x-2.5"
      >
        <div className="@max-[38rem]:col-start-2 @max-[38rem]:row-start-1 @min-[38rem]:col-start-1 @min-[38rem]:row-start-1 @min-[38rem]:pr-2.5">
          <p className="text-ink-muted [overflow-wrap:anywhere]">
            <Sentence loan={loan} title={title} />
          </p>
          {itsPlace && (
            <p className={cn(placeLook, "@max-[38rem]:hidden")}>{itsPlace}</p>
          )}
        </div>
        {/* Given back they keep their room, so that "Undo" stays put. */}
        <div className="@max-[38rem]:-ml-(--beside-avatar,0px) @min-[38rem]:col-span-1 col-span-full @min-[38rem]:col-start-1 @min-[38rem]:row-start-2 row-start-2">
          <LoanChips
            details={details}
            className={cn("pt-1.5", kept.has(loan) && "invisible")}
          />
          <ActionReason action={action} />
        </div>
        <Link
          to="/books/$bookId"
          params={{ bookId: book.id }}
          tabIndex={-1}
          aria-hidden
          className={cn(
            "@max-[14rem]:hidden @min-[38rem]:col-start-2 col-start-1 @min-[38rem]:row-span-2 row-start-1 shrink-0 @min-[38rem]:self-center",
            besideName,
          )}
        >
          <BookCover
            id={book.id}
            title={book.title}
            authors={book.authors}
            imageUrl={book.thumbnailUrl}
            size="small"
            className="h-[75px] w-[50px]"
          />
        </Link>
        <div className="@max-[38rem]:-ml-(--beside-avatar,0px) @min-[38rem]:contents col-span-full row-start-3 flex flex-wrap items-start gap-2 pt-3">
          <div
            className={cn(
              "@min-[38rem]:col-start-3 @min-[38rem]:row-span-2 @min-[38rem]:row-start-1 flex min-w-0 flex-col items-start @min-[38rem]:self-center",
              // In rem: large text puts them one below the other.
              remind && "@max-[38rem]:flex-[1_1_8rem]",
              besideName,
            )}
          >
            <ReturnButton
              action={action}
              book={title}
              word={t(isLent ? "itsBack" : "givenBack")}
              icon={<Icon aria-hidden size={18} />}
              className={cn(
                "wrap-anywhere touch:h-auto touch:min-h-11",
                remind && "@max-[38rem]:w-full",
                kept.hasMoved(loan) && "pointer-events-none",
              )}
            />
          </div>
          {remind && (
            <div
              className={cn(
                "@max-[38rem]:flex-[1_1_8rem] @min-[38rem]:col-span-full @min-[38rem]:row-start-3 @min-[38rem]:pt-3",
                kept.has(loan) && "invisible",
              )}
            >
              <RemindButton details={details} className="@max-[38rem]:w-full" />
            </div>
          )}
          {/* Below the button: above, it would push "Undo" from under the
              finger. */}
          {itsPlace && (
            <p className={cn(placeLook, "@min-[38rem]:hidden w-full")}>
              {itsPlace}
            </p>
          )}
        </div>
        <div
          className={cn(
            // No higher than a line on a phone, or a short sentence would stand
            // in the middle of its room.
            "@min-[38rem]:col-start-4 col-start-3 @min-[38rem]:row-span-2 row-start-1 @min-[38rem]:my-0 -my-[11px] @min-[38rem]:flex @min-[38rem]:h-[75px] items-center @min-[38rem]:self-center",
            besideName,
          )}
        >
          <LoanMenu
            details={details}
            remindInRow={remind}
            disabled={kept.has(loan)}
          />
        </div>
        {details.field && !kept.has(loan) && (
          <div className="col-span-full flex flex-col items-start gap-2 pt-3">
            <LoanField details={details} />
          </div>
        )}
      </div>
    </HeldRow>
  );
}
