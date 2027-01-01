import { useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Dialog, DialogContent } from "../../components/ui/dialog";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { type HeldKey, useHeld } from "../../lib/held";
import { invalidateHeld, queryKeys } from "../../lib/query-keys";
import type { Loan } from "./queries";

export const heldLoan = (loan: Loan): HeldKey => `loan:${loan.id}`;

/** Deletes a loan, which can be undone for a while. */
/** A row may not know its loan yet, and then offers nothing that calls this. */
export function useDeleteLoan(loan: Loan | undefined) {
  const { t } = useTranslation("loans");
  const queryClient = useQueryClient();
  const { hold } = useHeld();
  return () =>
    loan &&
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
}

/**
 * A reminder to send to who has a book lent out: `copy` puts it in the
 * clipboard, and `dialog` shows it where that fails.
 */
export function useReminder(loan: Loan | undefined) {
  const { t } = useTranslation("loans");
  const toast = useToast();
  const [isShown, setShown] = useState(false);
  const name = loan?.contact.name ?? "";
  const text = t("reminder.text", { name, title: loan?.book.title });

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
