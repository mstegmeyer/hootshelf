import {
  daysBetween,
  dueWeeks,
  fromIsoDate,
  isOverdue,
  loanChanges,
  maxLoanNote,
  moreTime,
  moreTimeSteps,
  sinceChange,
} from "@hootshelf/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronDown, MoreHorizontal } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { DateChip } from "../../components/ui/date-chip";
import { Dialog, DialogContent } from "../../components/ui/dialog";
import { EditInPlace } from "../../components/ui/edit-in-place";
import { FormError } from "../../components/ui/field";
import { controlBeside } from "../../components/ui/held-row";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { outlivesPage } from "../../lib/page-left";
import { useToday } from "../../lib/use-today";
import { BookCover } from "../books/book-cover";
import { PersonPicker, useChosenName } from "../contacts/person-picker";
import type { ContactChoice } from "../contacts/queries";
import { useDeleteLoan } from "./loan-dialogs";
import { type Loan, refreshLoans } from "./queries";
import { useLoanErrorMessage } from "./use-loan-error-message";

/** A day of this year goes without its year. */
export function useShortDay() {
  const format = useFormat();
  const today = useToday();
  return (iso: string) =>
    (iso.slice(0, 4) === today.slice(0, 4) ? format.dayMonth : format.date)(
      fromIsoDate(iso),
    );
}

/** The day a loan is due, unless it is late, and its note: a row's small print. */
export function LoanLine({
  loan,
  className,
}: {
  loan: Loan;
  className?: string;
}) {
  const { t } = useTranslation("loans");
  const shortDay = useShortDay();
  const today = useToday();
  const isDue = loan.endedOn === null && !isOverdue(loan, today);
  const words = [
    isDue &&
      loan.dueOn &&
      t(loan.direction === "lent" ? "card.dueBack" : "card.goesBack", {
        date: shortDay(loan.dueOn),
      }),
    loan.note,
  ].filter(Boolean);
  if (words.length === 0) return null;
  return (
    <p
      className={cn(
        "text-[13px] text-ink-muted leading-[18px] [overflow-wrap:anywhere]",
        className,
      )}
    >
      {words.join(" · ")}
    </p>
  );
}

export type OpenLoan = (loan: Loan, name: string, from: HTMLElement) => void;

/** The "…" of a loan's row. `name` is what the row calls the book. */
export function LoanMore({
  loan,
  name,
  disabled,
  onOpen,
}: {
  loan: Loan;
  name: string;
  disabled?: boolean;
  onOpen: OpenLoan;
}) {
  const { t } = useTranslation("loans");
  return (
    <button
      type="button"
      data-loan-more={loan.id}
      aria-haspopup="dialog"
      aria-label={t(
        loan.direction === "borrowed" ? "menu.labelBorrowed" : "menu.labelLent",
        { title: name, name: loan.contact.name },
      )}
      disabled={disabled}
      onClick={(event) => onOpen(loan, name, event.currentTarget)}
      className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-ink-muted hover:bg-raised hover:text-ink disabled:pointer-events-none disabled:opacity-60 md:size-9"
    >
      <MoreHorizontal aria-hidden size={18} />
    </button>
  );
}

const moreOf = (id: string) =>
  [...document.querySelectorAll<HTMLElement>(`[data-loan-more="${id}"]`)].find(
    (button) => button.checkVisibility(),
  );

/**
 * The sheet with everything about one loan. It belongs to a list and not to a
 * row, which goes once its book is back or somebody else has it.
 */
export function useLoanSheet() {
  const [opened, setOpened] = useState<{ loan: Loan; name: string }>();
  const [isOpen, setOpen] = useState(false);
  const beside = useRef<HTMLElement>(undefined);
  const open: OpenLoan = (loan, name, from) => {
    beside.current = controlBeside(from.closest("li, tr") ?? from);
    setOpened({ loan, name });
    setOpen(true);
  };
  return {
    isOpen,
    open,
    element: opened && (
      <Dialog open={isOpen} onOpenChange={setOpen}>
        <DialogContent
          title={opened.name}
          bare
          layout="sheet"
          className="max-w-[460px]"
          returnFocus={() => moreOf(opened.loan.id) ?? beside.current}
        >
          <LoanFacts
            opened={opened.loan}
            name={opened.name}
            close={() => setOpen(false)}
          />
        </DialogContent>
      </Dialog>
    ),
  };
}

/** No loan of a library is older, and a half-typed year is not one. */
const firstStartDay = "1900-01-01";

/** Everything about a loan, and each fact of it changed in its own line. */
function LoanFacts({
  opened,
  name,
  close,
}: {
  opened: Loan;
  name: string;
  close: () => void;
}) {
  const { t } = useTranslation(["loans", "today", "common"]);
  const queryClient = useQueryClient();
  const toast = useToast();
  const errorMessage = useLoanErrorMessage();
  const today = useToday();
  const shortDay = useShortDay();
  const [loan, setLoan] = useState(opened);
  const [picksPerson, setPicksPerson] = useState(false);
  const remove = useDeleteLoan(loan);
  const { book, contact, dueOn, endedOn } = loan;
  const isLent = loan.direction === "lent";
  const [offersUndo] = useState(endedOn === null || endedOn === today);

  const param = { id: loan.id };
  // The lists first: closing the sheet puts the focus back into one of them,
  // and a row that only then leaves would take it along.
  const onSuccess = async (answer: Loan) => {
    await refreshLoans(queryClient);
    setLoan(answer);
  };
  const save = useMutation({
    networkMode: "always",
    mutationFn: (json: ReturnType<typeof loanChanges>) =>
      unwrap(api.loans[":id"].$patch({ param, json }, outlivesPage)),
    onSuccess,
  });
  const giveBack = useMutation({
    networkMode: "always",
    mutationFn: () =>
      unwrap(
        api.loans[":id"].return.$post({ param, json: { endedOn: today } }),
      ),
    onSuccess,
  });
  const onError = (error: Error) =>
    toast({ message: errorMessage(error), tone: "error" });
  const change = (json: ReturnType<typeof loanChanges>) =>
    save.mutate(json, { onError });

  const dueDays = dueOn
    ? moreTimeSteps.map((step) => ({
        words: t(step === 1 ? "today:needs.oneWeek" : "today:needs.oneMonth"),
        day: moreTime(today, dueOn, step),
      }))
    : dueWeeks.map((weeks) => ({
        words: t("lend.weeks", { count: weeks }),
        day: moreTime(today, null, weeks),
      }));

  return (
    <>
      <div className="flex items-center gap-4 pr-9">
        <Link
          to="/books/$bookId"
          params={{ bookId: book.id }}
          onClick={close}
          aria-label={book.title}
          className="shrink-0"
        >
          <BookCover
            id={book.id}
            title={book.title}
            authors={book.authors}
            imageUrl={book.thumbnailUrl}
            size="small"
            className="h-24 w-16"
          />
        </Link>
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <p
            aria-hidden
            className="font-[560] font-serif text-[1.4375rem] leading-[1.2]"
          >
            {name}
          </p>
          <Standing loan={loan} />
        </div>
      </div>
      <dl className="rounded-card bg-raised px-4">
        <Fact label={t(isLent ? "sheet.lentTo" : "sheet.borrowedFrom")}>
          <Button
            variant="secondary"
            size="small"
            aria-expanded={picksPerson}
            onClick={() => setPicksPerson(!picksPerson)}
            className="max-w-full [overflow-wrap:anywhere]"
          >
            {contact.name}
            <ChevronDown aria-hidden size={16} />
          </Button>
        </Fact>
        {picksPerson && (
          <PersonField
            loan={loan}
            save={(chosen) => save.mutateAsync({ contact: chosen })}
            onClose={() => setPicksPerson(false)}
          />
        )}
        <Fact label={t("sheet.since")}>
          <DateChip
            value={loan.startedOn}
            label={shortDay(loan.startedOn)}
            fieldLabel={t("edit.startedOn")}
            about={t("sheet.since")}
            min={firstStartDay}
            max={endedOn ?? today}
            outOfRange={(day) =>
              t(day < firstStartDay ? "startTooOld" : "endBeforeStart")
            }
            save={(day) => day && change(sinceChange(loan, day))}
          />
        </Fact>
        {endedOn === null ? (
          <Fact label={t("edit.dueOn")}>
            <DateChip
              value={dueOn}
              label={dueOn ? shortDay(dueOn) : t("lend.pickDay")}
              fieldLabel={t("edit.dueOn")}
              about={t("edit.dueOn")}
              days={dueDays}
              min={loan.startedOn}
              max="9999-12-31"
              unknown={dueOn !== null && t("lend.removeDueOn")}
              outOfRange={t("dueBeforeStart")}
              save={(day) => change({ dueOn: day })}
            />
          </Fact>
        ) : (
          <Fact label={t("returned")}>
            <DateChip
              value={endedOn}
              label={shortDay(endedOn)}
              fieldLabel={t("edit.endedOn")}
              about={t("returned")}
              min={loan.startedOn}
              outOfRange={t("endBeforeStart")}
              save={(day) => day && change({ endedOn: day })}
            />
          </Fact>
        )}
        <Fact label={t("edit.note")}>
          <EditInPlace
            value={loan.note ?? ""}
            empty={t("lend.addNote")}
            label={t("edit.note")}
            pressLabel={
              loan.note
                ? t("card.note", { note: loan.note })
                : t("lend.addNote")
            }
            maxLength={maxLoanNote}
            save={(note) => save.mutateAsync({ note: note || null })}
            reason={(error) => errorMessage(error as Error)}
            className={cn(
              "w-full min-w-0 text-right touch:min-h-11",
              !loan.note && "font-semibold text-accent",
            )}
          />
        </Fact>
      </dl>
      <div className="flex flex-col gap-2">
        <FormError>
          {giveBack.error ? errorMessage(giveBack.error) : undefined}
        </FormError>
        {(endedOn === null || offersUndo) && (
          <Button
            variant={endedOn === null ? "primary" : "secondary"}
            pending={giveBack.isPending || save.isPending}
            onClick={() =>
              endedOn === null ? giveBack.mutate() : change({ endedOn: null })
            }
          >
            {endedOn !== null
              ? t("common:action.undo")
              : t(isLent ? "itsBack" : "givenBack")}
          </Button>
        )}
        <Button
          variant="ghost"
          className="text-danger"
          onClick={() => {
            // First the focus goes back to the row, which then offers "Undo".
            flushSync(close);
            setTimeout(remove);
          }}
        >
          {t("card.deleteEntry")}
        </Button>
      </div>
    </>
  );
}

/** How things stand, below the title. */
function Standing({ loan }: { loan: Loan }) {
  const { t } = useTranslation(["loans", "today"]);
  const today = useToday();
  const isLate = loan.endedOn === null && isOverdue(loan, today);
  if (isLate && loan.dueOn) {
    return (
      <p className="font-semibold text-danger text-sm">
        {t("today:needs.late", { count: daysBetween(loan.dueOn, today) })}
      </p>
    );
  }
  const { name } = loan.contact;
  return (
    <p className="text-ink-muted text-sm">
      {loan.endedOn !== null
        ? t("returned")
        : t(loan.direction === "lent" ? "lend.has" : "borrowedFromName", {
            name,
          })}
    </p>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-[52px] items-center justify-between gap-4 border-border border-t py-2 first:border-t-0">
      <dt className="shrink-0 text-ink-muted">{label}</dt>
      <dd className="flex min-w-0 flex-1 justify-end">{children}</dd>
    </div>
  );
}

function PersonField({
  loan,
  save,
  onClose,
}: {
  loan: Loan;
  save: (chosen: ContactChoice) => Promise<unknown>;
  onClose: () => void;
}) {
  const { t } = useTranslation(["contacts", "common"]);
  const errorMessage = useLoanErrorMessage();
  const [person, setPerson] = useState<ContactChoice>({ id: loan.contact.id });
  const [problem, setProblem] = useState<string>();
  const name = useChosenName(person);
  const choose = async (chosen: ContactChoice) => {
    const { contact } = loanChanges(loan, { ...loan, contact: chosen });
    try {
      if (contact) await save(contact);
      onClose();
    } catch (error) {
      setProblem(errorMessage(error as Error));
    }
  };
  const finish = () => (name ? void choose(person) : onClose());
  return (
    <div className="flex flex-col items-start gap-2 pb-4">
      <PersonPicker
        label={t("picker.label")}
        value={person}
        onChange={(chosen) => {
          setPerson(chosen);
          // A face is a choice made; a name is still being typed.
          if ("id" in chosen) void choose(chosen);
        }}
        onSubmit={finish}
      />
      <FormError>{problem}</FormError>
      {"name" in person && (
        <Button variant="secondary" size="small" onClick={finish}>
          {t("common:form.done")}
        </Button>
      )}
    </div>
  );
}
