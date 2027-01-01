import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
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
