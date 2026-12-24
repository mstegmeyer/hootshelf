import { fromIsoDate } from "@hootshelf/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { DropdownMenuItem } from "../../components/ui/dropdown-menu";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { formatPath } from "../locations/queries";
import { MoveCopyDialog, RemoveCopyDialog } from "./copy-dialogs";
import { CopyLoanActions } from "./copy-loan-actions";
import { dangerItem, ListRow, rowDetail } from "./list-row";
import type { BookDetail, CopyDetail } from "./queries";
import { StatusLine } from "./status-line";

/** A copy: where it is or who has it, lending, and in "…" moving and removal. */
export function CopyRow({
  book,
  copy,
}: {
  book: BookDetail;
  copy: CopyDetail;
}) {
  const { t } = useTranslation("books");
  const format = useFormat();
  const [dialog, setDialog] = useState<"move" | "remove">();
  const close = () => setDialog(undefined);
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
        action={<CopyLoanActions book={book} copy={copy} />}
        menu={
          !copy.loan && (
            <>
              <DropdownMenuItem onSelect={() => setDialog("move")}>
                {t("copies.move")}
              </DropdownMenuItem>
              <DropdownMenuItem
                className={dangerItem}
                onSelect={() => setDialog("remove")}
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
      {dialog === "move" && (
        <MoveCopyDialog book={book} copy={copy} onClose={close} />
      )}
      {dialog === "remove" && (
        <RemoveCopyDialog book={book} copy={copy} onClose={close} />
      )}
    </>
  );
}
