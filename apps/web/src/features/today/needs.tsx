import {
  daysBetween,
  fromIsoDate,
  type GoalTarget,
  isTooEarlyToBeBehind,
  moreTime as later,
  moreTimeFrom,
  moreTimeSteps,
} from "@hootshelf/core";
import {
  formatGoalPace,
  formatGoalProgress,
} from "@hootshelf/locales/goal-text";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Check, ChevronDown, Undo2 } from "lucide-react";
import { type ReactNode, useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { ActionReason } from "../../components/ui/action-button";
import { Button } from "../../components/ui/button";
import { DateChip } from "../../components/ui/date-chip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import { HeldRow } from "../../components/ui/held-row";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { useHeld } from "../../lib/held";
import { sessionQuery } from "../../lib/session";
import { useToday } from "../../lib/use-today";
import { BookCover } from "../books/book-cover";
import { GoalWindow } from "../journal/goals";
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
import { statisticsQuery } from "../statistics/queries";
import { useNeeds } from "./use-needs";

const rowLine = "border-border border-b py-3.5 last:border-b-0";
const rowGrid =
  "grid grid-cols-[54px_minmax(0,1fr)] items-center gap-x-5 gap-y-2.5 md:grid-cols-[54px_minmax(0,1fr)_auto]";
const row = `${rowGrid} ${rowLine}`;
const actions = "col-start-2 flex flex-wrap items-center gap-2 md:col-start-3";

/** What asks for you: late loans, and how far the goal is. */
export function Needs() {
  const { t } = useTranslation("today");
  const today = useToday();
  const { rows: late, all, queries } = useNeeds();
  const kept = useKept();
  const moreTime = useMoreTime(all);
  const failed = queries.find((query) => query.isLoadingError);

  // A loan with "Undo" on offer keeps its row, in the place it had.
  const rows = (["lent", "borrowed"] as const).flatMap((direction) => {
    const ofList = late.filter((loan) => loan.direction === direction);
    const given = moreTime.given.map(({ loan }) => loan);
    return withKept(direction, ofList, [...kept.loans, ...given], today);
  });

  return (
    <section aria-labelledby="today-needs">
      <h2 id="today-needs" className="font-serif text-section">
        {t("needs.title")}
      </h2>
      {failed ? (
        <QueryError
          error={failed.error}
          onRetry={() => {
            for (const query of queries) void query.refetch();
          }}
        />
      ) : (
        all &&
        rows.length === 0 && (
          <p className="py-2.5 text-ink-muted">{t("needs.nothing")}</p>
        )
      )}
      <ul>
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
      <Goal />
    </section>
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

/** The menu that was used goes with its row: only a lost focus is taken. */
const takeLostFocus = (button: HTMLButtonElement | null) => {
  if (document.activeElement === document.body) {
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

const share = (item: GoalTarget) => item.current / item.target;

function Ring({ share }: { share: number }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 48 48"
      className="size-[54px] -rotate-90 fill-none stroke-[9px]"
    >
      <circle cx="24" cy="24" r="19" className="stroke-chip" />
      <circle
        cx="24"
        cy="24"
        r="19"
        pathLength="100"
        strokeDasharray={`${Math.min(1, share) * 100} 100`}
        className="stroke-amber transition-[stroke-dasharray] duration-(--d-settle) ease-settle"
      />
    </svg>
  );
}

/** How one stands with this year's goal, of two the one further behind. */
function Goal() {
  const { t } = useTranslation(["today", "statistics", "journal"]);
  const { t: tStatistics } = useTranslation("statistics");
  const format = useFormat();
  const today = useToday();
  const year = Number(today.slice(0, 4));
  const isDecember = today.slice(5, 7) === "12";
  const userId = useQuery(sessionQuery).data?.user.id;
  const now = useQuery({
    ...statisticsQuery(userId, year),
    enabled: !!userId,
  });
  const next = useQuery({
    ...statisticsQuery(userId, year + 1),
    enabled: !!userId && isDecember,
  });
  const { has } = useHeld();
  const [editing, setEditing] = useState<number | null>(null);
  const close = useCallback(() => setEditing(null), []);

  if (now.isLoadingError) {
    return <QueryError error={now.error} onRetry={() => void now.refetch()} />;
  }
  if (!now.data || !userId) return null;
  const goal = has(`goal:${year}`) ? null : now.data.goal;
  const goals = (["pages", "books"] as const).flatMap((kind) => {
    const item = goal?.[kind];
    return item ? [{ kind, item }] : [];
  });
  const [shown, other] = goals.sort((a, b) => share(a.item) - share(b.item));
  const setNext =
    isDecember && next.data && (!next.data.goal || has(`goal:${year + 1}`));

  const button = (label: string, of: number) => (
    <Button variant="secondary" onClick={() => setEditing(of)}>
      {label}
    </Button>
  );

  let words: ReactNode = null;
  if (shown) {
    const { kind, item } = shown;
    const { current, target, pace } = item;
    const left = target - current;
    const amounts = {
      current: format.number(current),
      target: format.number(target),
      value: format.number(current),
      over: format.number(-left),
    };
    const done =
      left > 0
        ? null
        : left === 0
          ? kind === "pages"
            ? t("goal.pagesEven", amounts)
            : t("goal.booksEven", amounts)
          : kind === "pages"
            ? t("goal.pagesOver", amounts)
            : t("goal.booksOver", amounts);
    const heading =
      left <= 0
        ? t("goal.reached")
        : t(kind === "pages" ? "goal.pagesLeft" : "goal.booksLeft", {
            count: left,
            value: format.number(left),
          });
    const pacing =
      left > 0 && !isTooEarlyToBeBehind(pace, year, today)
        ? formatGoalPace(kind, pace, tStatistics, format.number)
        : null;
    words = (
      <p>
        <b className="block font-semibold">{heading}</b>
        {done ??
          [
            today.endsWith("-12-31") && t("goal.lastDay"),
            t("goal.read", amounts),
            pacing,
          ]
            .filter(Boolean)
            .join(" ")}
        {other && (
          <span className="block text-ink-muted text-sm">
            {formatGoalProgress(
              other.kind,
              other.item,
              tStatistics,
              format.number,
            )}
          </span>
        )}
      </p>
    );
  }

  return (
    <>
      {(shown || !isDecember || setNext) && (
        <div className={row}>
          <Ring share={shown ? share(shown.item) : 0} />
          {words ?? <p />}
          <div className={actions}>
            {shown && button(tStatistics("goal.edit"), year)}
            {!shown &&
              !isDecember &&
              button(t("journal:goals.set", { year }), year)}
            {setNext &&
              button(t("journal:goals.set", { year: year + 1 }), year + 1)}
          </div>
        </div>
      )}
      {editing !== null && (
        <GoalWindow userId={userId} year={editing} onClose={close} />
      )}
    </>
  );
}
