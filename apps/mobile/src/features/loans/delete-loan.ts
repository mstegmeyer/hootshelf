import { useTranslation } from "react-i18next";
import type { LoanItem } from "../../data/loans.ts";
import { deleteLoan } from "../../data/queue.ts";
import { localDb } from "../../local-db.ts";
import { callServer, Unreachable } from "../server/call.ts";
import { type HeldKey, useHeld } from "../sync/held.ts";
import { refresh, refreshCopy } from "../sync/refresh.ts";

export const heldLoan = (loan: LoanItem): HeldKey => `loan:${loan.id}`;

/** Deletes a loan, which its row lets undo for a while. Needs the server. */
export function useDeleteLoan() {
  const { t } = useTranslation("loans");
  const { hold } = useHeld();
  return (loan: LoanItem) =>
    hold({
      keys: [heldLoan(loan)],
      name: t("loanOf", { title: loan.book.title }),
      send: async () => {
        const deleted = await deleteLoan(localDb, loan.id, {
          sync: () => refresh(),
          remove: (id) =>
            callServer((api) => api.loans[":id"].$delete({ param: { id } })),
        });
        if (!deleted) throw new Unreachable();
      },
      refresh: refreshCopy,
    });
}
