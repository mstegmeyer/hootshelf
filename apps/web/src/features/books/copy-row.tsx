import { actionTimes, formatPath, fromIsoDate } from "@hootshelf/core";
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { type ReactNode, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { ActionReason } from "../../components/ui/action-button";
import { Button } from "../../components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import { EditInPlace } from "../../components/ui/edit-in-place";
import { Ring } from "../../components/ui/ring";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { useHeld, useHeldDeletions } from "../../lib/held";
import { outlivesPage } from "../../lib/page-left";
import { useErrorMessage } from "../../lib/use-error-message";
import {
  LoanChips,
  LoanField,
  useLoanDetails,
  useLoanMenu,
} from "../loans/loan-details";
import { heldLoan } from "../loans/loan-dialogs";
import { loansQuery } from "../loans/queries";
import { type CopyFormat, copyFormat, copyFormats } from "./copy-format";
import { CopyLoanActions, useCopyReturn } from "./copy-loan-actions";
import { CopyPlace, useShownPlace } from "./copy-place";
import { useHoldContents } from "./hold-removal";
import { dangerItem, ListRow, rowDetail } from "./list-row";
import {
  type BookDetail,
  bookQuery,
  type CopyDetail,
  refreshCatalogue,
} from "./queries";
import { heldCopy } from "./removal";
import { StatusLine } from "./status-line";

/** A copy: its place, format and note, or who has it; lending and removal. */
export function CopyRow({
  book,
  copy,
  isNew,
  onUndone,
}: {
  book: BookDetail;
  copy: CopyDetail;
  /** It was just made here. */
  isNew: boolean;
  onUndone: () => void;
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
  const shown = useShownPlace(copy);
  const queryClient = useQueryClient();
  const toast = useToast();
  const change = useMutation({
    // One request after the other, so that the last choice is the one kept.
    scope: { id: `copy:${copy.id}` },
    networkMode: "always",
    mutationFn: (json: { format?: CopyFormat | null; note?: string }) =>
      unwrap(
        api.books[":id"].copies[":copyId"].$patch(
          { param: { id: book.id, copyId: copy.id }, json },
          outlivesPage,
        ),
      ),
    onSuccess: (answer) => {
      queryClient.setQueryData(bookQuery(book.id).queryKey, answer);
      void refreshCatalogue(queryClient);
    },
  });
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
  const path = shown ? formatPath(shown.path) : "";
  const noteWords = copy.note
    ? t("house.note", { note: copy.note })
    : undefined;
  const name = copy.format
    ? t(`copies.formats.${copy.format}`)
    : t("copies.copy");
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

  const formatMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`${t("copies.format")}: ${name}`}
        className="inline-flex cursor-pointer items-center gap-1 rounded-md hover:underline touch:min-h-11"
      >
        {name}
        <ChevronDown aria-hidden size={14} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuRadioGroup
          value={copy.format ?? ""}
          onValueChange={(value) =>
            change.mutate(
              { format: copyFormat(value) },
              {
                onError: (error) =>
                  toast({ message: errorMessage(error), tone: "error" }),
              },
            )
          }
        >
          {[...copyFormats, ""].map((value) => (
            <DropdownMenuRadioItem key={value} value={value}>
              {value
                ? t(`copies.formats.${value as CopyFormat}`)
                : t("details.none")}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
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
        name={name}
        title={formatMenu}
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
            <>
              {isNew && (
                <Button
                  data-new-undo
                  variant="ghost"
                  size="small"
                  onClick={() => {
                    onUndone();
                    removeCopy(copy);
                  }}
                >
                  <Ring phase="undo" ms={actionTimes.undo} />
                  {t("common:action.undo")}
                </Button>
              )}
              <CopyLoanActions book={book} copy={copy} giveBack={giveBack} />
            </>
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
            <DropdownMenuItem
              disabled={mustStay(held)}
              className={dangerItem}
              onSelect={() => removeCopy(copy)}
            >
              {t("copies.remove")}
            </DropdownMenuItem>
          )
        }
      >
        <span
          className={cn(
            rowDetail,
            lent && "font-medium text-lent md:font-normal md:text-ink-muted",
          )}
        >
          {lent ? (
            <>
              <span className="hidden md:inline">
                {path ? (
                  <StatusLine icon="location">{path}</StatusLine>
                ) : (
                  t("copies.noLocation")
                )}
              </span>
              <span className="md:hidden">{press(lent)}</span>
            </>
          ) : (
            <CopyPlace
              bookId={book.id}
              copy={copy}
              label={
                path
                  ? t("head.stands", { place: path })
                  : t("head.standsNowhere")
              }
              className="hover:underline"
            >
              {path ? (
                <StatusLine icon="location">{path}</StatusLine>
              ) : (
                t("copies.noLocation")
              )}
            </CopyPlace>
          )}
        </span>
        <EditInPlace
          value={copy.note ?? ""}
          label={t("copies.note")}
          shown={noteWords}
          pressLabel={noteWords ?? t("house.addNote")}
          empty={t("house.addNote")}
          maxLength={500}
          save={(note) => change.mutateAsync({ note })}
          className={cn(rowDetail, "self-start touch:min-h-11")}
        />
      </ListRow>
      {loanMenu.dialog}
    </>
  );
}
