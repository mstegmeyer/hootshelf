import { daysBetween } from "@hootshelf/core";
import { Link } from "@tanstack/react-router";
import { Bell, Check, Undo2 } from "lucide-react";
import { Popover } from "radix-ui";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActionReason } from "../../components/ui/action-button";
import { HeldRow } from "../../components/ui/held-row";
import { leaves } from "../../components/ui/leaves";
import { useToday } from "../../lib/use-today";
import { BookCover } from "../books/book-cover";
import { withKept } from "../loans/kept-loans";
import { heldLoan } from "../loans/loan-dialogs";
import {
  LoanLine,
  LoanMore,
  type OpenLoan,
  useLoanSheet,
  useShortDay,
} from "../loans/loan-sheet";
import type { Loan } from "../loans/queries";
import { ReturnButton } from "../loans/return-button";
import { type Kept, useKept, useReturnFromRow } from "../loans/use-kept";
import { whichCopy } from "../people/by-person";
import { useNeeds } from "./use-needs";

const rowLine = "border-border border-b py-3.5 last:border-b-0";
const rowGrid =
  "grid grid-cols-[54px_minmax(0,1fr)] items-center gap-x-5 gap-y-2.5";
const actions = "col-start-2 flex flex-wrap items-center gap-2";

/** Shows only while something waits for you, and opens what it is in a bubble. */
export function NeedsBell() {
  const { t } = useTranslation("today");
  const { count } = useNeeds();
  const [open, setOpen] = useState(false);
  const place = useRef<HTMLDivElement>(null);
  return (
    // Takes the focus when the bell has gone with the last of them.
    <div ref={place} tabIndex={-1} className="outline-none">
      <Popover.Root modal open={open} onOpenChange={setOpen}>
        {/* The bubble hangs on it, also once its last row is done with. */}
        {(count > 0 || open) && (
          <Popover.Trigger
            aria-label={t("needs.bell", { count })}
            className="relative flex size-11 cursor-pointer items-center justify-center rounded-full hover:bg-white/14"
          >
            <Bell aria-hidden size={22} strokeWidth={1.75} />
            <span
              aria-hidden
              className="absolute top-2 right-2 size-2.5 rounded-full bg-amber forced-colors:bg-[Highlight]"
            />
          </Popover.Trigger>
        )}
        <Popover.Portal>
          <Popover.Content
            ref={leaves}
            aria-label={t("needs.title")}
            collisionPadding={12}
            arrowPadding={22}
            onCloseAutoFocus={(event) => {
              if (count > 0) return;
              event.preventDefault();
              place.current?.focus();
            }}
            className="z-50 flex max-h-(--radix-popover-content-available-height) w-[min(26rem,calc(100vw-24px))] origin-(--radix-popover-content-transform-origin) animate-bubble-in flex-col rounded-card bg-surface shadow-float data-leaving:animate-bubble-out forced-colors:border"
          >
            <div className="flex flex-col gap-3 overflow-y-auto p-5">
              <h2 className="font-[560] font-serif text-xl leading-7">
                {t("needs.title")}
              </h2>
              <Needs onDone={() => setOpen(false)} />
            </div>
            <Popover.Arrow width={22} height={11} className="fill-surface" />
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}

/** The late loans, each until it is done with; `onDone` comes after the last. */
function Needs({ onDone }: { onDone: () => void }) {
  const today = useToday();
  const { rows: late } = useNeeds();
  const kept = useKept();
  const sheet = useLoanSheet();

  // A loan with "Undo" on offer keeps its row, in the place it had.
  const rows = (["lent", "borrowed"] as const).flatMap((direction) => {
    const ofList = late.filter((loan) => loan.direction === direction);
    return withKept(direction, ofList, kept.loans, today);
  });

  const isDone = rows.length === 0 && !sheet.isOpen;
  const latestDone = useRef(onDone);
  latestDone.current = onDone;
  useEffect(() => {
    if (isDone) latestDone.current();
  }, [isDone]);

  return (
    <>
      <ul className="-my-3.5">
        {rows.map((loan) => (
          <LoanRow
            key={loan.id}
            loan={loan}
            among={rows}
            kept={kept}
            onOpen={sheet.open}
          />
        ))}
      </ul>
      {sheet.element}
    </>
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

function LoanRow({
  loan,
  among,
  kept,
  onOpen,
}: {
  loan: Loan;
  /** The rows: a title that occurs twice says which copy it is. */
  among: readonly Loan[];
  kept: Kept;
  onOpen: OpenLoan;
}) {
  const { t } = useTranslation(["today", "loans", "books", "common"]);
  const { action, place } = useReturnFromRow(loan, kept);
  const day = useShortDay();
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
  const Icon = isLent ? Undo2 : Check;
  const due = loan.dueOn ?? today;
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
          <LoanLine loan={loan} className="pt-1" />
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
