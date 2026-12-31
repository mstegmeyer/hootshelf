import { todayIso } from "@hootshelf/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ActionButton } from "../../components/ui/action-button";
import { type Action, useAction } from "../../components/ui/use-action";
import { api, unwrap } from "../../lib/api";
import { refreshLoans } from "./queries";
import { useLoanErrorMessage } from "./use-loan-error-message";

/**
 * Marks a loan returned, and takes that back while "Undo" is on offer. The
 * pages have the new state at once: `onReturned` is called before it comes, to
 * keep the button there, and `onOver` when nothing can be taken back any more.
 */
export function useReturn({
  loanId,
  endedOn,
  onReturned,
  onOver,
}: {
  /** Looked up only on the press: a copy does not name its loan. */
  loanId: () => Promise<string>;
  /** Today, if left out. */
  endedOn?: string;
  onReturned: () => void;
  onOver?: () => void;
}) {
  const { t } = useTranslation("loans");
  const queryClient = useQueryClient();
  // Mutations, so that an expired session leads to the sign-in page. Without a
  // connection they fail at once, which the button can say.
  const giveBack = useMutation({
    networkMode: "always",
    mutationFn: async () =>
      unwrap(
        api.loans[":id"].return.$post({
          param: { id: await loanId() },
          json: { endedOn: endedOn ?? todayIso() },
        }),
      ),
  });
  const reopen = useMutation({
    networkMode: "always",
    mutationFn: (id: string) =>
      unwrap(
        api.loans[":id"].$patch({ param: { id }, json: { endedOn: null } }),
      ),
  });
  return useAction({
    run: async () => {
      const loan = await giveBack.mutateAsync();
      onReturned();
      void refreshLoans(queryClient);
      return loan;
    },
    undo: async (loan) => {
      await reopen.mutateAsync(loan.id);
      await refreshLoans(queryClient);
    },
    settled: onOver,
    gone: t("return.done"),
    errorMessage: useLoanErrorMessage(),
  });
}

/** "Mark returned". Its place also needs an `ActionReason` for the `action`. */
export function ReturnButton({
  action,
  book,
  className,
}: {
  action: Action;
  /** The book's title. */
  book: string;
  className?: string;
}) {
  const { t } = useTranslation("loans");
  return (
    <ActionButton
      action={action}
      words={{ idle: t("markReturned"), done: t("returned") }}
      about={book}
      variant="secondary"
      className={className}
    />
  );
}
