import { loanChanges, todayIso } from "@hootshelf/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal } from "lucide-react";
import { type FormEvent, type ReactNode, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogTrigger,
} from "../../components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import { Field, FormError } from "../../components/ui/field";
import { useToast } from "../../components/ui/toast";
import { ApiError, api, unwrap } from "../../lib/api";
import { useErrorMessage } from "../../lib/use-error-message";
import { PersonPicker, useChosenName } from "../contacts/person-picker";
import type { ContactChoice } from "../contacts/queries";
import { type Loan, refreshLoans } from "./queries";

/** A loan's refusals that the person can fix in the form, in words. */
export function useLoanErrorMessage() {
  const { t } = useTranslation("loans");
  const errorMessage = useErrorMessage();
  return (error: Error) =>
    error instanceof ApiError && error.code === "due_before_start"
      ? t("dueBeforeStart")
      : error instanceof ApiError && error.code === "ends_before_start"
        ? t("endBeforeStart")
        : errorMessage(error);
}

/**
 * "Mark returned": asks for the day the book came back, today by default.
 * `loanId` may be looked up only when the user confirms.
 */
export function ReturnDialog({
  loanId,
  startedOn,
  book,
  who,
  trigger,
}: {
  loanId: () => Promise<string>;
  startedOn: string;
  /** The book's title, shown under the dialog's title. */
  book: string;
  /** Who has the book, as "Lent to …" or "Borrowed from …". */
  who: string;
  trigger: ReactNode;
}) {
  const { t } = useTranslation(["loans", "common"]);
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [endedOn, setEndedOn] = useState(() => todayIso());
  const toast = useToast();

  const markReturned = useMutation({
    mutationFn: async () =>
      unwrap(
        api.loans[":id"].return.$post({
          param: { id: await loanId() },
          json: { endedOn },
        }),
      ),
    onSuccess: async () => {
      await refreshLoans(queryClient);
      toast({ message: t("return.done") });
      setOpen(false);
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    markReturned.mutate();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setEndedOn(todayIso());
        markReturned.reset();
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent title={t("return.title")} layout="sheet">
        <p className="text-sm">
          <span className="font-semibold">{book}</span> · {who}
        </p>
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
          <FormError>
            {markReturned.error ? errorMessage(markReturned.error) : undefined}
          </FormError>
          <DialogFooter>
            <Button type="submit" pending={markReturned.isPending}>
              {t("markReturned")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * A loan row's menu: a reminder to copy for a book lent out, and
 * corrections (edit or delete the loan).
 */
export function LoanMenu({ loan }: { loan: Loan }) {
  const { t } = useTranslation("loans");
  const toast = useToast();
  const [dialog, setDialog] = useState<"edit" | "delete" | "reminder">();
  const onOpenChange = (open: boolean) => {
    if (!open) setDialog(undefined);
  };
  const asksBack = loan.direction === "lent" && !loan.endedOn;
  const reminder = t("reminder.text", {
    name: loan.contact.name,
    title: loan.book.title,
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
          className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-ink-muted hover:bg-sidebar hover:text-ink md:size-9"
        >
          <MoreHorizontal aria-hidden size={18} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {asksBack && (
            <DropdownMenuItem onSelect={() => void copyReminder()}>
              {t("menu.copyReminder")}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => setDialog("edit")}>
            {t("menu.edit")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setDialog("delete")}>
            {t("menu.delete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <EditLoanDialog
        loan={loan}
        open={dialog === "edit"}
        onOpenChange={onOpenChange}
      />
      <DeleteLoanDialog
        loan={loan}
        open={dialog === "delete"}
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

function DeleteLoanDialog({ loan, open, onOpenChange }: DialogProps) {
  const { t } = useTranslation(["loans", "common"]);
  const cancel = useRef<HTMLButtonElement>(null);
  const textId = useId();
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () =>
      unwrap(api.loans[":id"].$delete({ param: { id: loan.id } })),
    onSuccess: async () => {
      onOpenChange(false);
      await refreshLoans(queryClient);
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={t("delete.title")}
        describedBy={textId}
        initialFocus={cancel}
      >
        <div id={textId} className="flex flex-col gap-5 text-sm">
          <p>
            <span className="font-semibold">{loan.book.title}</span> ·{" "}
            {loan.direction === "lent"
              ? t("lentToName", { name: loan.contact.name })
              : t("borrowedFromName", { name: loan.contact.name })}
          </p>
          <p>{t("delete.text")}</p>
        </div>
        <FormError>
          {remove.error ? errorMessage(remove.error) : undefined}
        </FormError>
        <DialogFooter>
          <Button
            variant="dangerSolid"
            pending={remove.isPending}
            onClick={() => remove.mutate()}
          >
            {t("delete.submit")}
          </Button>
          <DialogClose asChild>
            <Button ref={cancel} variant="secondary">
              {t("common:form.cancel")}
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
