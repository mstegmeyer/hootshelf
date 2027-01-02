import {
  actionTimes,
  dueWeeks,
  fromIsoDate,
  isOverdue,
  loanChanges,
  maxLoanNote,
  moreTime,
  sinceChange,
  todayIso,
} from "@hootshelf/core";
import {
  type QueryClient,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { MoreHorizontal } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActionReason } from "../../components/ui/action-button";
import { Button } from "../../components/ui/button";
import { DateChip } from "../../components/ui/date-chip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import { EditInPlace } from "../../components/ui/edit-in-place";
import { FormError } from "../../components/ui/field";
import { controlBeside } from "../../components/ui/held-row";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { outlivesPage } from "../../lib/page-left";
import { useToday } from "../../lib/use-today";
import { PersonPicker, useChosenName } from "../contacts/person-picker";
import type { ContactChoice } from "../contacts/queries";
import { useDeleteLoan, useReminder } from "./loan-dialogs";
import { type Loan, refreshLoans } from "./queries";
import { useReturn } from "./return-button";
import { useLoanErrorMessage } from "./use-loan-error-message";

type LoanField = "since" | "person" | "returned" | "note";

/**
 * What the parts of a loan's row share: the one field that is open and the "…"
 * which has the focus back from it. `name` is what the buttons call the book,
 * if its title is not enough.
 */
export function useLoanDetails<L extends Loan | undefined>(
  loan: L,
  name = loan?.book.title ?? "",
) {
  const [field, setField] = useState<LoanField | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  /** Set once the book is back on a day picked here, and its row about to go. */
  const cameBack = useRef(false);
  /** Closes `closing`, and not a field opened in its place meanwhile. */
  const close = (closing: LoanField) => {
    setField((open) => (open === closing ? null : open));
    // Once the field has gone; not from where the person has moved to.
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) trigger.current?.focus();
    });
  };
  return { loan, name, field, setField, close, trigger, cameBack };
}
export type LoanDetails = ReturnType<typeof useLoanDetails<Loan>>;

function useSaveLoan(loan: Loan) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: ReturnType<typeof loanChanges>) =>
      unwrap(
        api.loans[":id"].$patch(
          { param: { id: loan.id }, json: change },
          outlivesPage,
        ),
      ),
    onSuccess: () => refreshLoans(queryClient),
  });
}

function useShortDay() {
  const format = useFormat();
  const today = useToday();
  return (iso: string) =>
    (iso.slice(0, 4) === today.slice(0, 4) ? format.dayMonth : format.date)(
      fromIsoDate(iso),
    );
}

/** The day an open loan is due, and the note: each is changed by a press. */
export function LoanChips({
  details,
  due = true,
  className,
}: {
  details: LoanDetails;
  /** Where the row offers the due day itself, not here. */
  due?: boolean;
  className?: string;
}) {
  const { t } = useTranslation("loans");
  const { loan, name, field, close } = details;
  const save = useSaveLoan(loan);
  const errorMessage = useLoanErrorMessage();
  const toast = useToast();
  const shortDay = useShortDay();
  const isOpen = loan.endedOn === null;
  const words = loan.note
    ? t("card.note", { note: loan.note })
    : t("lend.addNote");
  // A returned row shows a note only once it has one; "…" adds the first.
  const showsNote = isOpen || loan.note !== null || field === "note";
  if (!showsNote && !(due && isOpen)) return null;
  return (
    <div
      className={cn("flex flex-wrap items-center gap-x-3 gap-y-1.5", className)}
    >
      {due && isOpen && (
        <DateChip
          value={loan.dueOn}
          label={
            loan.dueOn
              ? t(
                  loan.direction === "lent" ? "card.dueBack" : "card.goesBack",
                  { date: shortDay(loan.dueOn) },
                )
              : t("lend.noDueOn")
          }
          fieldLabel={t("edit.dueOn")}
          about={name}
          days={dueWeeks.map((weeks) => ({
            words: t("lend.weeks", { count: weeks }),
            day: moreTime(todayIso(), null, weeks),
          }))}
          min={loan.startedOn}
          max="9999-12-31"
          unknown={loan.dueOn !== null && t("lend.removeDueOn")}
          outOfRange={t("dueBeforeStart")}
          save={(dueOn) =>
            void save
              .mutateAsync({ dueOn })
              .catch((error: Error) =>
                toast({ message: errorMessage(error), tone: "error" }),
              )
          }
        />
      )}
      {showsNote && (
        <EditInPlace
          // From "…" it is the field at once.
          key={field === "note" ? "field" : "text"}
          startOpen={field === "note"}
          onClose={() => field === "note" && close("note")}
          value={loan.note ?? ""}
          empty={t("lend.addNote")}
          label={t("edit.note")}
          shown={loan.note ? words : undefined}
          pressLabel={`${words}, ${name}`}
          maxLength={maxLoanNote}
          save={(note) => save.mutateAsync({ note: note || null })}
          reason={(error) => errorMessage(error as Error)}
          className={cn(
            "min-w-0 text-sm leading-5 touch:min-h-11",
            loan.note ? "text-ink" : "font-semibold text-accent",
          )}
        />
      )}
    </div>
  );
}

const dots =
  "flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-ink-muted hover:bg-raised hover:text-ink disabled:pointer-events-none disabled:opacity-60 md:size-9";

/** What a loan's "…" holds, for a row that has a menu of its own. */
export function useLoanMenu(
  details: ReturnType<typeof useLoanDetails<Loan | undefined>>,
  {
    remindInRow = false,
    onChoose,
  }: {
    /** The row has a button for the reminder already. */
    remindInRow?: boolean;
    onChoose?: () => void;
  } = {},
) {
  const { t } = useTranslation("loans");
  const { loan, setField, trigger, cameBack, name } = details;
  const remove = useDeleteLoan(loan);
  const reminder = useReminder(loan);
  const shortDay = useShortDay();
  const opensField = useRef(false);
  const isOpen = loan?.endedOn === null;
  const unfold = (next: LoanField) => () => {
    opensField.current = true;
    onChoose?.();
    setField(next);
  };

  // The row of a loan returned on another day goes at once, and the menu with
  // it, which has the focus back from the field.
  useLayoutEffect(
    () => () => {
      const row = trigger.current?.closest("li, tr");
      if (!row || !cameBack.current) return;
      const focused = document.activeElement;
      if (focused !== document.body && !row.contains(focused)) return;
      const beside = controlBeside(row);
      queueMicrotask(() => beside?.focus({ preventScroll: true }));
    },
    [trigger, cameBack],
  );

  return {
    label: t(
      loan?.direction === "borrowed" ? "menu.labelBorrowed" : "menu.labelLent",
      { title: name, name: loan?.contact.name },
    ),
    /** A field that opens takes the focus, not the "…". */
    onClosed: (event: Event) => {
      if (opensField.current) event.preventDefault();
      opensField.current = false;
    },
    items: loan && (
      <>
        {isOpen && loan.direction === "lent" && !remindInRow && (
          <DropdownMenuItem onSelect={reminder.copy}>
            {t("menu.copyReminder")}
          </DropdownMenuItem>
        )}
        {!isOpen && loan.note === null && (
          <DropdownMenuItem onSelect={unfold("note")}>
            {t("lend.addNote")}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={unfold("since")}>
          {t("card.since", { date: shortDay(loan.startedOn) })}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={unfold("person")}>
          {t("card.someoneElse")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={unfold("returned")}>
          {loan.direction === "lent"
            ? t("card.cameBack")
            : t("menu.returnedOn")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={remove}>
          {t("card.deleteEntry")}
        </DropdownMenuItem>
      </>
    ),
    dialog: reminder.dialog,
  };
}

/** The "…" of a loan's row. */
export function LoanMenu({
  details,
  remindInRow,
  disabled,
}: {
  details: LoanDetails;
  remindInRow?: boolean;
  disabled?: boolean;
}) {
  const menu = useLoanMenu(details, { remindInRow });
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          ref={details.trigger}
          data-loan-menu={details.loan.id}
          aria-label={menu.label}
          disabled={disabled}
          className={dots}
        >
          <MoreHorizontal aria-hidden size={18} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" onCloseAutoFocus={menu.onClosed}>
          {menu.items}
        </DropdownMenuContent>
      </DropdownMenu>
      {menu.dialog}
    </>
  );
}

/** The field that "…" opens in the row, of which the note stands above. */
export function LoanField({ details }: { details: LoanDetails }) {
  const { field } = details;
  if (field === "since") return <SinceField details={details} />;
  if (field === "person") return <PersonField details={details} />;
  if (field === "returned") return <ReturnedField details={details} />;
  return null;
}

/** The loan as the server has it now, if it is still in its list. */
async function fetchLoan({ id, book, direction, endedOn }: Loan) {
  const list = endedOn === null ? direction : "returned";
  const query = { bookId: book.id, limit: "100" };
  const { items } = await unwrap(api.loans[list].$get({ query }));
  return items.find((loan) => loan.id === id);
}

/** Puts the first day and the due day back, unless they have changed since. */
async function moveBack(
  queryClient: QueryClient,
  loan: Loan,
  moved: ReturnType<typeof sinceChange>,
) {
  const now = await fetchLoan(loan);
  if (now?.startedOn !== moved.startedOn || now.dueOn !== moved.dueOn) return;
  const { startedOn, dueOn } = loan;
  await unwrap(
    api.loans[":id"].$patch({
      param: { id: loan.id },
      json: { startedOn, dueOn },
    }),
  );
  await refreshLoans(queryClient);
}

/** No loan of a library is older, and a half-typed year is not one. */
const firstStartDay = "1900-01-01";

function SinceField({ details }: { details: LoanDetails }) {
  const { t } = useTranslation("loans");
  const { loan, name, close } = details;
  const queryClient = useQueryClient();
  const save = useSaveLoan(loan);
  const errorMessage = useLoanErrorMessage();
  const toast = useToast();
  const today = useToday();
  const shortDay = useShortDay();
  const refuse = (error: Error) =>
    toast({ message: errorMessage(error), tone: "error" });
  const moveSince = async (day: string) => {
    const change = sinceChange(loan, day);
    await save.mutateAsync(change);
    // The due day moved without being asked for: said, with a way back.
    if (!change.dueOn) return;
    toast({
      message: t("card.dueMoved", { date: shortDay(change.dueOn) }),
      undo: {
        ms: actionTimes.undo,
        onClick: () => void moveBack(queryClient, loan, change).catch(refuse),
      },
    });
  };
  return (
    <DateChip
      value={loan.startedOn}
      label={t("edit.startedOn")}
      about={name}
      min={firstStartDay}
      max={loan.endedOn ?? today}
      outOfRange={(day) =>
        t(day < firstStartDay ? "startTooOld" : "endBeforeStart")
      }
      field={{ onClose: () => close("since") }}
      save={(day) => {
        if (day !== null) void moveSince(day).catch(refuse);
      }}
    />
  );
}

/**
 * Where the focus goes once a loan has moved to another person: to its "…" in
 * the new place, else to what stood `beside` it, else to the heading. Only a
 * focus that went with the old row is taken.
 */
function followLoan(id: string, beside: HTMLElement | undefined) {
  // Gone with the old row, it is on the page, or for a click in Safari, which
  // focuses no button, on the sheet around it.
  if (!document.activeElement?.contains(document.querySelector("main"))) return;
  const moved = [
    ...document.querySelectorAll<HTMLElement>(`[data-loan-menu="${id}"]`),
  ].find((menu) => menu.checkVisibility());
  const next = moved ?? (beside?.isConnected ? beside : undefined);
  if (next) return next.focus();
  const heading = document.querySelector<HTMLElement>("main h1");
  if (heading) heading.tabIndex = -1;
  heading?.focus();
}

function PersonField({ details }: { details: LoanDetails }) {
  const { t } = useTranslation(["contacts", "common"]);
  const { loan, close, trigger } = details;
  const save = useSaveLoan(loan);
  const errorMessage = useLoanErrorMessage();
  const [person, setPerson] = useState<ContactChoice>({ id: loan.contact.id });
  const name = useChosenName(person);
  // After the menu, which holds the focus until it has gone.
  const picker = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const timer = setTimeout(() =>
      picker.current
        ?.querySelector<HTMLElement>('[aria-pressed="true"]')
        ?.focus(),
    );
    return () => clearTimeout(timer);
  }, []);
  const choose = (chosen: ContactChoice) => {
    if (save.isPending) return;
    const { contact } = loanChanges(loan, { ...loan, contact: chosen });
    if (!contact) {
      close("person");
      return;
    }
    const row = picker.current?.closest("li, tr");
    const beside = row ? controlBeside(row) : undefined;
    // Not `mutate`, whose callbacks a row that has moved no longer hears.
    save.mutateAsync({ contact }).then(
      () => {
        close("person");
        // After the lists, which reach the page a moment later.
        setTimeout(() =>
          requestAnimationFrame(() => {
            if (!trigger.current?.isConnected) followLoan(loan.id, beside);
          }),
        );
      },
      // The field says why.
      () => {},
    );
  };
  const finish = () => {
    if (name) choose(person);
    else close("person");
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Escape from within
    <div
      ref={picker}
      className="flex w-full flex-col items-start gap-2"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || save.isPending) return;
        event.preventDefault();
        close("person");
      }}
    >
      <PersonPicker
        label={t("picker.label")}
        value={person}
        onChange={(chosen) => {
          setPerson(chosen);
          // A face is a choice made; a name is still being typed.
          if ("id" in chosen) choose(chosen);
        }}
        onSubmit={finish}
      />
      <FormError>{save.error ? errorMessage(save.error) : undefined}</FormError>
      <Button
        variant="secondary"
        size="small"
        pending={save.isPending}
        onClick={finish}
      >
        {t("common:form.done")}
      </Button>
    </div>
  );
}

function ReturnedField({ details }: { details: LoanDetails }) {
  const { loan } = details;
  return loan.endedOn === null ? (
    <GiveBackField details={details} />
  ) : (
    <ReturnedDayField details={details} />
  );
}

/** The day an open loan ended: naming it marks the book returned. */
function GiveBackField({ details }: { details: LoanDetails }) {
  const { t } = useTranslation("loans");
  const { loan, name, close, cameBack } = details;
  const picked = useRef<string>(undefined);
  const action = useReturn({
    loanId: async () => loan.id,
    book: name,
    direction: loan.direction,
    endedOn: () => picked.current,
    // Gone, the field leaves its "Undo" to the message at the bottom.
    onReturned: () => {
      cameBack.current = true;
      close("returned");
    },
  });
  // Known before the field hands over what was typed as the page is left.
  const isLeft = useRef(false);
  useLayoutEffect(() => {
    isLeft.current = false;
    cameBack.current = false;
    return () => {
      isLeft.current = true;
    };
  }, [cameBack]);
  const giveBack = (day: string) => {
    if (cameBack.current) return;
    picked.current = day;
    action.press();
    // This press has come after the button's own leaving.
    if (isLeft.current) action.leave();
  };
  return (
    <>
      <DateChip
        value={null}
        label={t("return.returnedOn")}
        about={name}
        min={loan.startedOn}
        outOfRange={t("endBeforeStart")}
        field={{ onClose: (saved) => !saved && close("returned") }}
        save={(day) => day && giveBack(day)}
      />
      <ActionReason action={action} />
    </>
  );
}

function ReturnedDayField({ details }: { details: LoanDetails }) {
  const { t } = useTranslation("loans");
  const { loan, name, close } = details;
  const save = useSaveLoan(loan);
  const errorMessage = useLoanErrorMessage();
  const toast = useToast();
  return (
    <DateChip
      value={loan.endedOn}
      label={t("return.returnedOn")}
      about={name}
      min={loan.startedOn}
      outOfRange={t("endBeforeStart")}
      field={{ onClose: () => close("returned") }}
      save={(day) => {
        if (day === null) return;
        void save
          .mutateAsync({ endedOn: day })
          .catch((error: Error) =>
            toast({ message: errorMessage(error), tone: "error" }),
          );
      }}
    />
  );
}

/** The button for a late book, which until then is in "…". */
export function RemindButton({
  details,
  className,
}: {
  details: LoanDetails;
  className?: string;
}) {
  const { t } = useTranslation("loans");
  const { loan, name } = details;
  const reminder = useReminder(loan);
  const words = t("card.remind", { name: loan.contact.name });
  return (
    <>
      <Button
        variant="secondary"
        className={cn("max-w-full wrap-anywhere", className)}
        aria-label={`${words}, ${name}`}
        onClick={reminder.copy}
      >
        {words}
      </Button>
      {reminder.dialog}
    </>
  );
}

export const remindsInRow = (loan: Loan, today: string) =>
  loan.direction === "lent" && isOverdue(loan, today);
