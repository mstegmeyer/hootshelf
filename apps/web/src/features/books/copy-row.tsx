import { formatPath, fromIsoDate } from "@hootshelf/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActionReason } from "../../components/ui/action-button";
import { DropdownMenuItem } from "../../components/ui/dropdown-menu";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { ReturnDialog } from "../loans/loan-dialogs";
import { fetchCopyLoanId } from "../loans/queries";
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
  const { t } = useTranslation(["books", "loans"]);
  const format = useFormat();
  const [dialog, setDialog] = useState<"returnedOn" | "move">();
  const close = () => setDialog(undefined);
  const giveBack = useCopyReturn(book.title, copy);
  const { heldLabel, mustStay, removeCopy } = useHoldContents(book);
  const held = heldCopy(copy.id);
  const place = copy.location ? (
    <StatusLine icon="location">{formatPath(copy.location.path)}</StatusLine>
  ) : (
    t("copies.noLocation")
  );
  let lent = null;
  if (copy.loan) {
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

  return (
    <>
      <ListRow
        held={{ key: held, label: heldLabel(held, t("copies.removedCopy")) }}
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
            {lent || t("copies.onShelf")}
          </span>
        }
        action={<CopyLoanActions book={book} copy={copy} giveBack={giveBack} />}
        reason={<ActionReason action={giveBack.action} />}
        menu={
          copy.loan ? (
            <DropdownMenuItem onSelect={() => setDialog("returnedOn")}>
              {t("loans:menu.returnedOn")}
            </DropdownMenuItem>
          ) : (
            <>
              <DropdownMenuItem onSelect={() => setDialog("move")}>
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
          {lent && <span className="md:hidden">{lent}</span>}
        </span>
      </ListRow>
      {copy.loan && (
        <ReturnDialog
          loanId={() => fetchCopyLoanId(copy.id)}
          startedOn={copy.loan.startedOn}
          book={book.title}
          direction="lent"
          who={t("loans:lentToName", { name: copy.loan.contactName })}
          open={dialog === "returnedOn"}
          onOpenChange={(open) => !open && close()}
        />
      )}
      {dialog === "move" && (
        <MoveCopyDialog book={book} copy={copy} onClose={close} />
      )}
    </>
  );
}
