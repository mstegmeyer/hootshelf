import { loanChanges, todayIso } from "@hootshelf/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal } from "lucide-react";
import {
  type FormEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { ActionReason } from "../../components/ui/action-button";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
} from "../../components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import { Field, FormError } from "../../components/ui/field";
import { controlBeside } from "../../components/ui/held-row";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { type HeldKey, useHeld } from "../../lib/held";
import { invalidateHeld, queryKeys } from "../../lib/query-keys";
import { PersonPicker, useChosenName } from "../contacts/person-picker";
import type { ContactChoice } from "../contacts/queries";
import { type Loan, refreshLoans } from "./queries";
import { useReturn } from "./return-button";
import { useLoanErrorMessage } from "./use-loan-error-message";

/** "Returned on another day…": asks for the day the book came back. */
export function ReturnDialog({
  open,
  onOpenChange,
  onReturned,
  who,
  ...form
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onReturned?: () => void;
  /** Who has the book, as "Lent to …" or "Borrowed from …". */
  who: string;
} & Omit<ReturnFormProps, "onDone">) {
  const { t } = useTranslation("loans");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t("return.title")} layout="sheet">
        <p className="text-sm">
          <span className="font-semibold">{form.book}</span> · {who}
        </p>
        {open && (
          <ReturnForm
            {...form}
            onDone={() => {
              onReturned?.();
              onOpenChange(false);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

type ReturnFormProps = {
  /** Looked up only when the user confirms. */
  loanId: () => Promise<string | undefined>;
  /** The book's title. */
  book: string;
  direction: Loan["direction"];
  startedOn: string;
  onDone: () => void;
};

function ReturnForm({ startedOn, onDone, ...loan }: ReturnFormProps) {
  const { t } = useTranslation("loans");
  const [endedOn, setEndedOn] = useState(() => todayIso());
  // Once the dialog has closed, the message at the bottom offers "Undo".
  const action = useReturn({ ...loan, endedOn, onReturned: onDone });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    action.press();
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field
        label={t("return.returnedOn")}
        type="date"
        value={endedOn}
        min={startedOn}
        onChange={(event) => setEndedOn(event.target.value)}
        autoFocus
        required
      />
      <ActionReason action={action} />
      <DialogFooter>
        <Button
          type="submit"
          pending={action.phase === "pressed" || action.phase === "working"}
        >
          {t("markReturned")}
        </Button>
      </DialogFooter>
    </form>
  );
}

export const heldLoan = (loan: Loan): HeldKey => `loan:${loan.id}`;

/**
 * A loan row's menu: a return on another day, a reminder to copy for a book
 * lent out, and corrections (edit or delete the loan).
 */
export function LoanMenu({
  loan,
  name = loan.book.title,
  disabled,
}: {
  loan: Loan;
  /** What the buttons call the book, if its title is not enough. */
  name?: string;
  disabled?: boolean;
}) {
  const { t } = useTranslation("loans");
  const queryClient = useQueryClient();
  const { hold } = useHeld();
  const [dialog, setDialog] = useState<"returnedOn" | "edit">();
  const reminder = useReminder(loan);
  const onOpenChange = (open: boolean) => {
    if (!open) setDialog(undefined);
  };
  const trigger = useRef<HTMLButtonElement>(null);
  const isReturned = useRef(false);
  // The row of a loan returned on another day goes at once, and the menu with
  // it, which has the focus back from the window or is about to get it.
  useLayoutEffect(
    () => () => {
      const row = trigger.current?.closest("li, tr");
      if (!row || !isReturned.current) return;
      const focused = document.activeElement;
      const isElsewhere =
        focused !== document.body &&
        !row.contains(focused) &&
        !focused?.closest("[role=dialog]");
      if (isElsewhere) return;
      const beside = controlBeside(row);
      queueMicrotask(() => beside?.focus({ preventScroll: true }));
    },
    [],
  );
  const asksBack = loan.direction === "lent" && !loan.endedOn;
  const remove = () =>
    hold({
      keys: [heldLoan(loan)],
      name: t("loanOf", { title: loan.book.title }),
      send: (init) =>
        unwrap(api.loans[":id"].$delete({ param: { id: loan.id } }, { init })),
      refresh: () =>
        invalidateHeld(
          queryClient,
          "loans",
          queryKeys.loans.list(loan.endedOn ? "returned" : loan.direction),
        ),
    });

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          ref={trigger}
          aria-label={t("menu.label", { title: name })}
          disabled={disabled}
          className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-ink-muted hover:bg-raised hover:text-ink disabled:pointer-events-none disabled:opacity-60 md:size-9"
        >
          <MoreHorizontal aria-hidden size={18} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {!loan.endedOn && (
            <DropdownMenuItem onSelect={() => setDialog("returnedOn")}>
              {t("menu.returnedOn")}
            </DropdownMenuItem>
          )}
          {asksBack && (
            <DropdownMenuItem onSelect={reminder.copy}>
              {t("menu.copyReminder")}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => setDialog("edit")}>
            {t("menu.edit")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={remove}>
            {t("menu.delete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {!loan.endedOn && (
        <ReturnDialog
          loanId={async () => loan.id}
          startedOn={loan.startedOn}
          book={name}
          direction={loan.direction}
          onReturned={() => {
            isReturned.current = true;
          }}
          who={
            loan.direction === "lent"
              ? t("lentToName", { name: loan.contact.name })
              : t("borrowedFromName", { name: loan.contact.name })
          }
          open={dialog === "returnedOn"}
          onOpenChange={onOpenChange}
        />
      )}
      <EditLoanDialog
        loan={loan}
        open={dialog === "edit"}
        onOpenChange={onOpenChange}
      />
      {reminder.dialog}
    </>
  );
}

/**
 * A reminder to send to who has a book lent out: `copy` puts it in the
 * clipboard, and `dialog` shows it where that fails.
 */
export function useReminder(loan: Loan) {
  const { t } = useTranslation("loans");
  const toast = useToast();
  const [isShown, setShown] = useState(false);
  const name = loan.contact.name;
  const text = t("reminder.text", { name, title: loan.book.title });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ message: t("reminder.copied") });
    } catch {
      // No clipboard outside a secure context, such as plain http on the LAN.
      setShown(true);
      toast({ message: t("reminder.copyFailed") });
    }
  };

  return {
    copy: () => void copy(),
    dialog: (
      <ReminderDialog
        name={name}
        text={text}
        open={isShown}
        onOpenChange={setShown}
      />
    ),
  };
}

/** Shows the reminder selected, to copy by hand where copying failed. */
function ReminderDialog({
  name,
  text,
  open,
  onOpenChange,
}: {
  name: string;
  text: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation(["loans", "common"]);
  const messageId = useId();
  const message = useRef<HTMLTextAreaElement>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={t("reminder.title", { name })}
        initialFocus={message}
      >
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={messageId}
            className="font-semibold text-[13px] leading-[18px]"
          >
            {t("reminder.label")}
          </label>
          <textarea
            ref={message}
            id={messageId}
            readOnly
            rows={4}
            value={text}
            onFocus={(event) => event.currentTarget.select()}
            className="resize-none rounded-lg border border-border bg-raised px-3 py-2 text-ink text-sm"
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}

type DialogProps = {
  loan: Loan;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

function EditLoanDialog({ loan, open, onOpenChange }: DialogProps) {
  const { t } = useTranslation(["loans", "common"]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t("edit.title")} layout="sheet">
        <p className="-mt-4 text-ink-muted text-sm">{loan.book.title}</p>
        {open && (
          <EditLoanForm loan={loan} onDone={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function EditLoanForm({ loan, onDone }: { loan: Loan; onDone: () => void }) {
  const { t } = useTranslation(["loans", "contacts"]);
  const errorMessage = useLoanErrorMessage();
  const queryClient = useQueryClient();
  // The list behind the form may load a newer loan meanwhile.
  const [opened] = useState(loan);
  const [person, setPerson] = useState<ContactChoice>({
    id: opened.contact.id,
  });
  const [startedOn, setStartedOn] = useState(opened.startedOn);
  const [endedOn, setEndedOn] = useState(opened.endedOn ?? "");
  const [dueOn, setDueOn] = useState(opened.dueOn ?? "");
  const [note, setNote] = useState(opened.note ?? "");
  const name = useChosenName(person);

  const save = useMutation({
    mutationFn: () =>
      unwrap(
        api.loans[":id"].$patch({
          param: { id: opened.id },
          json: loanChanges(opened, {
            contact: person,
            startedOn,
            endedOn: endedOn || null,
            dueOn: dueOn || null,
            note,
          }),
        }),
      ),
    onSuccess: async () => {
      await refreshLoans(queryClient);
      onDone();
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (name) save.mutate();
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <PersonPicker
        label={t("contacts:picker.label")}
        value={person}
        onChange={setPerson}
        autoFocus
      />
      <Field
        label={t("edit.startedOn")}
        type="date"
        value={startedOn}
        max={endedOn || undefined}
        onChange={(event) => setStartedOn(event.target.value)}
        required
      />
      {opened.endedOn && (
        <Field
          label={t("edit.endedOn")}
          type="date"
          value={endedOn}
          min={startedOn}
          onChange={(event) => setEndedOn(event.target.value)}
          required
        />
      )}
      {!opened.endedOn && (
        <Field
          label={t("edit.dueOn")}
          type="date"
          value={dueOn}
          min={startedOn}
          onChange={(event) => setDueOn(event.target.value)}
        />
      )}
      <Field
        label={t("edit.note")}
        value={note}
        onChange={(event) => setNote(event.target.value)}
        maxLength={500}
      />
      <FormError>{save.error ? errorMessage(save.error) : undefined}</FormError>
      <DialogFooter>
        <Button type="submit" disabled={!name} pending={save.isPending}>
          {t("edit.save")}
        </Button>
      </DialogFooter>
    </form>
  );
}
