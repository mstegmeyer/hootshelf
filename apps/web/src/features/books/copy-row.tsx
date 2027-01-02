import { formatPath, fromIsoDate } from "@hootshelf/core";
import { useInfiniteQuery } from "@tanstack/react-query";
import { type ReactNode, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { ActionReason } from "../../components/ui/action-button";
import { DropdownMenuItem } from "../../components/ui/dropdown-menu";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { useHeld, useHeldDeletions } from "../../lib/held";
import { useErrorMessage } from "../../lib/use-error-message";
import {
  LoanChips,
  LoanField,
  useLoanDetails,
  useLoanMenu,
} from "../loans/loan-details";
import { heldLoan } from "../loans/loan-dialogs";
import { loansQuery } from "../loans/queries";
import { MoveCopyDialog } from "./copy-dialogs";
import { CopyLoanActions, useCopyReturn } from "./copy-loan-actions";
import { useHoldContents } from "./hold-removal";
import { dangerItem, ListRow, rowDetail } from "./list-row";
import type { BookDetail, CopyDetail } from "./queries";
import { heldCopy } from "./removal";
import { StatusLine } from "./status-line";

/** A copy: where it is or who has it, lending, and in "…" moving and removal. */
export function CopyRow({
  book,
  copy,
}: {
  book: BookDetail;
  copy: CopyDetail;
}) {
  const lentLoans = useInfiniteQuery({
    ...loansQuery("lent", { bookId: book.id }),
    enabled: copy.loan !== null,
  });
  const loan = copy.loan
    ? lentLoans.data?.pages
        .flatMap((page) => page.items)
        .find((item) => item.copy?.id === copy.id)
    : undefined;
  // A press on the line opens what the loan's row has.
  const [isOpen, setOpen] = useState(false);
  const details = useLoanDetails(loan, book.title);
  const loanMenu = useLoanMenu(details, { onChoose: () => setOpen(true) });
  const { t } = useTranslation(["books", "loans", "common"]);
  const format = useFormat();
  const [isMoving, setMoving] = useState(false);
  const giveBack = useCopyReturn(book.title, copy);
  const { heldLabel, mustStay, removeCopy } = useHoldContents(book);
  const held = heldCopy(copy.id);
  const { has } = useHeld();
  const { subscribe, sending } = useHeldDeletions();
  const sent = useSyncExternalStore(subscribe, sending);
  const errorMessage = useErrorMessage();
  // A deleted entry leaves the copy on the shelf, before the server says so.
  const deleted = loan && has(heldLoan(loan)) ? heldLoan(loan) : undefined;
  const isLent = copy.loan !== null && !deleted;
  const place = copy.location ? (
    <StatusLine icon="location">{formatPath(copy.location.path)}</StatusLine>
  ) : (
    t("copies.noLocation")
  );
  let lent = null;
  if (copy.loan && isLent) {
    const loan = {
      name: copy.loan.contactName,
      date: format.date(fromIsoDate(copy.loan.startedOn)),
    };
    lent = (
      <StatusLine icon="lent" label={t("copies.lentTo", loan)}>
        {t("copies.since", loan)}
      </StatusLine>
    );
  }
  const press = (line: ReactNode) =>
    loan ? (
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setOpen((open) => !open)}
        className="cursor-pointer rounded-md text-left hover:underline touch:min-h-11"
      >
        {line}
      </button>
    ) : (
      line
    );

  return (
    <>
      <ListRow
        // Its row offers "Undo" for the entry, until that is being sent.
        held={
          deleted && !sent.has(deleted)
            ? { key: deleted, label: t("loans:deleted", { title: book.title }) }
            : { key: held, label: heldLabel(held, t("copies.removedCopy")) }
        }
        format="print"
        name={
          copy.format ? t(`copies.formats.${copy.format}`) : t("copies.copy")
        }
        badge={
          <span
            className={cn(
              "hidden rounded-full px-2.5 py-0.5 font-medium text-xs leading-[18px] md:inline",
              lent
                ? "bg-lent-tint text-lent"
                : "bg-accent-tint-light text-accent",
            )}
          >
            {lent ? press(lent) : t("copies.onShelf")}
          </span>
        }
        action={
          // The server would still refuse to lend it again.
          !deleted && (
            <CopyLoanActions book={book} copy={copy} giveBack={giveBack} />
          )
        }
        reason={
          <>
            <ActionReason action={giveBack.action} />
            {isOpen && loan && !deleted && (
              <div className="flex basis-full flex-col items-start gap-2">
                <LoanChips details={{ ...details, loan }} />
                <LoanField details={{ ...details, loan }} />
              </div>
            )}
          </>
        }
        menuRef={details.trigger}
        menuLabel={loan && !deleted ? loanMenu.label : undefined}
        menuDisabled={isLent && !loan && !lentLoans.isError}
        onMenuClosed={loanMenu.onClosed}
        menu={
          isLent && !loan && lentLoans.isError ? (
            <>
              <DropdownMenuItem disabled>
                {errorMessage(lentLoans.error)}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void lentLoans.refetch()}>
                {t("common:errors.retry")}
              </DropdownMenuItem>
            </>
          ) : isLent ? (
            loanMenu.items
          ) : (
            <>
              <DropdownMenuItem onSelect={() => setMoving(true)}>
                {t("copies.move")}
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={mustStay(held)}
                className={dangerItem}
                onSelect={() => removeCopy(copy)}
              >
                {t("copies.remove")}
              </DropdownMenuItem>
            </>
          )
        }
      >
        <span
          className={cn(
            rowDetail,
            lent && "font-medium text-lent md:font-normal md:text-ink-muted",
          )}
        >
          <span className={cn(lent && "hidden md:inline")}>{place}</span>
          {lent && <span className="md:hidden">{press(lent)}</span>}
        </span>
      </ListRow>
      {loanMenu.dialog}
      {isMoving && (
        <MoveCopyDialog
          book={book}
          copy={copy}
          onClose={() => setMoving(false)}
        />
      )}
    </>
  );
}
