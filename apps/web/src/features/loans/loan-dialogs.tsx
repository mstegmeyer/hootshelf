import { loanChanges, todayIso } from "@hootshelf/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal } from "lucide-react";
import { type FormEvent, useId, useRef, useState } from "react";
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
  book,
  who,
  ...form
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The book's title, shown under the dialog's title. */
  book: string;
  /** Who has the book, as "Lent to …" or "Borrowed from …". */
  who: string;
} & Omit<ReturnFormProps, "onDone">) {
  const { t } = useTranslation("loans");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t("return.title")} layout="sheet">
        <p className="text-sm">
          <span className="font-semibold">{book}</span> · {who}
        </p>
        {open && <ReturnForm {...form} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

type ReturnFormProps = {
  /** Looked up only when the user confirms. */
  loanId: () => Promise<string | undefined>;
  startedOn: string;
  onDone: () => void;
};

function ReturnForm({ loanId, startedOn, onDone }: ReturnFormProps) {
  const { t } = useTranslation("loans");
  const [endedOn, setEndedOn] = useState(() => todayIso());
  // Once the dialog has closed, the message at the bottom offers "Undo".
  const action = useReturn({ loanId, endedOn, onReturned: onDone });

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
  disabled,
}: {
  loan: Loan;
  disabled?: boolean;
}) {
  const { t } = useTranslation("loans");
  const queryClient = useQueryClient();
  const toast = useToast();
  const { hold } = useHeld();
  const [dialog, setDialog] = useState<"returnedOn" | "edit" | "reminder">();
  const onOpenChange = (open: boolean) => {
    if (!open) setDialog(undefined);
  };
  const asksBack = loan.direction === "lent" && !loan.endedOn;
  const reminder = t("reminder.text", {
    name: loan.contact.name,
    title: loan.book.title,
  });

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

  const copyReminder = async () => {
    try {
      await navigator.clipboard.writeText(reminder);
      toast({ message: t("reminder.copied") });
    } catch {
      // No clipboard outside a secure context, such as plain http on the LAN.
      setDialog("reminder");
      toast({ message: t("reminder.copyFailed") });
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={t("menu.label", { title: loan.book.title })}
          disabled={disabled}
          className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-ink-muted hover:bg-sidebar hover:text-ink disabled:pointer-events-none disabled:opacity-60 md:size-9"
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
            <DropdownMenuItem onSelect={() => void copyReminder()}>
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
          book={loan.book.title}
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
      {asksBack && (
        <ReminderDialog
          name={loan.contact.name}
          text={reminder}
          open={dialog === "reminder"}
          onOpenChange={onOpenChange}
        />
      )}
    </>
  );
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
            className="resize-none rounded-lg border border-border bg-ground px-3 py-2 text-ink text-sm"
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
