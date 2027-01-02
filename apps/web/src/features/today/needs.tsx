import {
  daysBetween,
  fromIsoDate,
  moreTime as later,
  moreTimeFrom,
  moreTimeSteps,
} from "@hootshelf/core";
import { Link } from "@tanstack/react-router";
import { Bell, Check, ChevronDown, Undo2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActionReason } from "../../components/ui/action-button";
import { Button } from "../../components/ui/button";
import { DateChip } from "../../components/ui/date-chip";
import { Dialog, DialogContent } from "../../components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import { HeldRow } from "../../components/ui/held-row";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { useToday } from "../../lib/use-today";
import { BookCover } from "../books/book-cover";
import { withKept } from "../loans/kept-loans";
import {
  LoanChips,
  LoanField,
  LoanMenu,
  useLoanDetails,
} from "../loans/loan-details";
import { heldLoan, useReminder } from "../loans/loan-dialogs";
import { type Given, useMoreTime } from "../loans/more-time";
import type { Loan } from "../loans/queries";
import { ReturnButton } from "../loans/return-button";
import { type Kept, useKept, useReturnFromRow } from "../loans/use-kept";
import { whichCopy } from "../people/by-person";
import { useNeeds } from "./use-needs";

const rowLine = "border-border border-b py-3.5 last:border-b-0";
const rowGrid =
  "grid grid-cols-[54px_minmax(0,1fr)] items-center gap-x-5 gap-y-2.5";
const row = `${rowGrid} ${rowLine}`;
const actions = "col-start-2 flex flex-wrap items-center gap-2";

/** Shows only while something waits for you, and opens what it is. */
export function NeedsBell() {
  const { t } = useTranslation("today");
  const { count } = useNeeds();
  const [open, setOpen] = useState(false);
  const place = useRef<HTMLDivElement>(null);
  return (
    // Takes the focus when the bell has gone with the last of them.
    <div ref={place} tabIndex={-1} className="outline-none">
      {count > 0 && (
        <button
          type="button"
          aria-label={t("needs.bell", { count })}
          onClick={() => setOpen(true)}
          className="relative flex size-11 cursor-pointer items-center justify-center rounded-full hover:bg-white/14"
        >
          <Bell aria-hidden size={22} strokeWidth={1.75} />
          <span
            aria-hidden
            className="absolute top-2 right-2 size-2.5 rounded-full bg-amber forced-colors:bg-[Highlight]"
          />
        </button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          title={t("needs.title")}
          layout="sheet"
          className="max-w-[560px]"
          returnFocus={() => place.current}
        >
          <Needs onDone={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** The late loans, each until it is done with; `onDone` comes after the last. */
function Needs({ onDone }: { onDone: () => void }) {
  const today = useToday();
  const { rows: late, all } = useNeeds();
  const kept = useKept();
  const moreTime = useMoreTime(all);

  // A loan with "Undo" on offer keeps its row, in the place it had.
  const rows = (["lent", "borrowed"] as const).flatMap((direction) => {
    const ofList = late.filter((loan) => loan.direction === direction);
    const given = moreTime.given.map(({ loan }) => loan);
    return withKept(direction, ofList, [...kept.loans, ...given], today);
  });

  const isDone = rows.length === 0;
  const latestDone = useRef(onDone);
  latestDone.current = onDone;
  useEffect(() => {
    if (isDone) latestDone.current();
  }, [isDone]);

  return (
    <ul className="-my-3.5">
      {rows.map((loan) => {
        const given = moreTime.given.find((one) => one.loan.id === loan.id);
        return given ? (
          <GivenRow
            key={loan.id}
            busy={moreTime.isBusy(loan.id)}
            given={given}
            onUndo={() => void moreTime.undo(given)}
          />
        ) : (
          <LoanRow
            key={loan.id}
            loan={loan}
            among={rows}
            kept={kept}
            busy={moreTime.isBusy(loan.id)}
            onMoreTime={(dueOn) => void moreTime.give(loan, dueOn)}
          />
        );
      })}
    </ul>
  );
}

function RowCover({ loan }: { loan: Loan }) {
  const { book } = loan;
  return (
    <Link
      to="/books/$bookId"
      params={{ bookId: book.id }}
      aria-label={book.title}
    >
      <BookCover
        id={book.id}
        title={book.title}
        authors={book.authors}
        imageUrl={book.thumbnailUrl}
        size="small"
        className="h-[81px] w-[54px]"
      />
    </Link>
  );
}

function useDay() {
  const format = useFormat();
  const today = useToday();
  return (iso: string) =>
    (iso.slice(0, 4) === today.slice(0, 4) ? format.dayMonth : format.date)(
      fromIsoDate(iso),
    );
}

/**
 * The menu that was used goes with its row: only a lost focus is taken, which
 * falls to the page or, in a window, to the window itself.
 */
const takeLostFocus = (button: HTMLButtonElement | null) => {
  if (document.activeElement?.matches("body, [role=dialog]")) {
    button?.focus({ preventScroll: true });
  }
};

function GivenRow({
  given: { loan, dueOn },
  busy,
  onUndo,
}: {
  given: Given;
  busy: boolean;
  onUndo: () => void;
}) {
  const { t } = useTranslation(["today", "common"]);
  const day = useDay();
  return (
    <li className={row} data-loan-row={loan.id}>
      <RowCover loan={loan} />
      <p role="status">
        <b className="block font-semibold">
          {loan.direction === "lent"
            ? t("needs.hasMore", { name: loan.contact.name })
            : t("needs.youHaveMore")}
        </b>
        {t("needs.dueBack", { title: loan.book.title, date: day(dueOn) })}
      </p>
      <div className={actions}>
        <Button
          variant="secondary"
          aria-label={t("common:action.about", {
            word: t("common:action.undo"),
            about: loan.book.title,
          })}
          pending={busy}
          onClick={onUndo}
          ref={takeLostFocus}
        >
          <Undo2 aria-hidden size={18} />
          {t("common:action.undo")}
        </Button>
      </div>
    </li>
  );
}

function LoanRow({
  loan,
  among,
  kept,
  busy,
  onMoreTime,
}: {
  loan: Loan;
  /** The rows: a title that occurs twice says which copy it is. */
  among: readonly Loan[];
  kept: Kept;
  /** Its new due day is being sent. */
  busy: boolean;
  onMoreTime: (dueOn: string) => void;
}) {
  const { t } = useTranslation(["today", "loans", "books", "common"]);
  const { action, place } = useReturnFromRow(loan, kept);
  const reminder = useReminder(loan);
  const [isMenuOpen, setMenuOpen] = useState(false);
  const day = useDay();
  const today = useToday();
  const isLent = loan.direction === "lent";
  const name = loan.contact.name;
  const twins = among.filter(
    (other) => other.id !== loan.id && other.book.title === loan.book.title,
  );
  // Copies that share their place and format differ in the day they went.
  const which =
    whichCopy(loan, among, (format) => t(`books:copies.formats.${format}`)) ??
    (twins.length > 0 ? day(loan.startedOn) : undefined);
  const title = which ? `${loan.book.title} (${which})` : loan.book.title;
  const details = useLoanDetails(loan, title);
  const Icon = isLent ? Undo2 : Check;
  const due = loan.dueOn ?? today;
  const stepWords = { 1: t("needs.oneWeek"), month: t("needs.oneMonth") };
  const moreTime = useRef<HTMLButtonElement>(null);
  const [picksDay, setPicksDay] = useState(false);
  const earliest = moreTimeFrom(today, loan.dueOn);
  const opensField = useRef(false);
  return (
    <HeldRow
      held={heldLoan(loan)}
      label={t("loans:deleted", { title })}
      className={rowLine}
    >
      <div className={rowGrid} data-loan-row={loan.id}>
        <RowCover loan={loan} />
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <p className="font-semibold">
            {isLent
              ? t("needs.stillHas", { name, title })
              : t("needs.youStillHave", { name, title })}
          </p>
          <p className="text-ink-muted text-sm">
            {t(isLent ? "needs.lentOn" : "needs.borrowedOn", {
              since: day(loan.startedOn),
              due: day(due),
            })}
            {" · "}
            <span className="font-semibold text-danger">
              {t("needs.late", { count: daysBetween(due, today) })}
            </span>
          </p>
          {/* "More time" changes the due day here. */}
          <LoanChips
            details={details}
            due={false}
            className={cn("pt-1", kept.has(loan) && "invisible")}
          />
          {!kept.has(loan) && <LoanField details={details} />}
          <ActionReason action={action} />
        </div>
        <div {...place} className={actions}>
          <ReturnButton
            action={action}
            book={title}
            word={t(isLent ? "loans:itsBack" : "loans:givenBack")}
            icon={<Icon aria-hidden size={18} />}
            className={kept.hasMoved(loan) ? "pointer-events-none" : undefined}
          />
          {!kept.has(loan) && (
            <>
              {isLent && (
                <Button
                  variant="ghost"
                  aria-label={`${t("needs.remind", { name })}: ${title}`}
                  onClick={reminder.copy}
                >
                  {t("needs.remind", { name })}
                </Button>
              )}
              {picksDay ? (
                <DateChip
                  value={null}
                  label={t("loans:edit.dueOn")}
                  about={title}
                  min={earliest}
                  max="9999-12-31"
                  outOfRange={t("needs.notLater", { date: day(earliest) })}
                  save={(dueOn) => dueOn && onMoreTime(dueOn)}
                  field={{
                    onClose: () => {
                      setPicksDay(false);
                      requestAnimationFrame(() =>
                        takeLostFocus(moreTime.current),
                      );
                    },
                  }}
                />
              ) : (
                <DropdownMenu
                  open={isMenuOpen}
                  onOpenChange={(open) => setMenuOpen(open && !busy)}
                >
                  <DropdownMenuTrigger asChild>
                    <Button
                      ref={moreTime}
                      variant="ghost"
                      pending={busy}
                      aria-label={`${t("needs.moreTime")}: ${title}`}
                    >
                      {t("needs.moreTime")}
                      <ChevronDown aria-hidden size={16} />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="end"
                    // The field takes the focus, not the button.
                    onCloseAutoFocus={(event) => {
                      if (opensField.current) event.preventDefault();
                      opensField.current = false;
                    }}
                  >
                    {moreTimeSteps.map((step) => (
                      <DropdownMenuItem
                        key={step}
                        onSelect={() =>
                          onMoreTime(later(today, loan.dueOn, step))
                        }
                      >
                        {stepWords[step]}
                      </DropdownMenuItem>
                    ))}
                    <DropdownMenuItem
                      onSelect={() => {
                        opensField.current = true;
                        setPicksDay(true);
                      }}
                    >
                      {t("loans:lend.pickDay")}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
              <LoanMenu details={details} remindInRow />
            </>
          )}
          {reminder.dialog}
        </div>
      </div>
    </HeldRow>
  );
}
