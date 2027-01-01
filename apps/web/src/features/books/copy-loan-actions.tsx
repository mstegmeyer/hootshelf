import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { LendButton, useLend } from "../loans/lend-panel";
import { fetchCopyLoanId } from "../loans/queries";
import { ReturnButton, useReturn } from "../loans/return-button";
import type { BookDetail, CopyDetail } from "./queries";

/** The return of a lent copy of `book`, its title, for its `CopyLoanActions`. */
export function useCopyReturn(book: string, copy: CopyDetail) {
  const place = useRef<HTMLDivElement>(null);
  const [canUndo, setCanUndo] = useState(false);
  const action = useReturn({
    loanId: () => fetchCopyLoanId(copy.id),
    book,
    direction: "lent",
    onReturned: () => setCanUndo(true),
    onOver: () => {
      if (!place.current?.contains(document.activeElement)) {
        setCanUndo(false);
        return;
      }
      flushSync(() => setCanUndo(false));
      // "Lend" now, or the same button after an undo.
      place.current.querySelector("button")?.focus();
    },
  });
  return { action, canUndo, place };
}

/**
 * Loan buttons in a copy's row: "Lend", or "Mark returned" while it is lent
 * and until that cannot be undone any more.
 */
export function CopyLoanActions({
  book,
  copy,
  giveBack: { action, canUndo, place },
}: {
  book: BookDetail;
  copy: CopyDetail;
  giveBack: ReturnType<typeof useCopyReturn>;
}) {
  const { t } = useTranslation("loans");
  const lend = useLend(place);
  return (
    <div ref={place} className="flex min-w-0">
      {(copy.loan || canUndo) && !lend.isBusy ? (
        <ReturnButton
          action={action}
          book={book.title}
          size="small"
          className="wrap-anywhere"
        />
      ) : (
        <LendButton
          lend={lend}
          book={book}
          copyId={copy.id}
          label={t("lend.submit")}
          variant="secondary"
          size="small"
        />
      )}
    </div>
  );
}
