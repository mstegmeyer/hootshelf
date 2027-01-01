import {
  actionTimes,
  audiobookOnly,
  type HeadButtons,
  headButtons,
} from "@hootshelf/core";
import { MoreHorizontal } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActionReason } from "../../components/ui/action-button";
import { Button } from "../../components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import { useToast } from "../../components/ui/toast";
import { ListenButton } from "../audiobooks/listen-button";
import { audiobookOf } from "../audiobooks/queries";
import { LendButton, useLend } from "../loans/lend-panel";
import { fetchCopyLoanId } from "../loans/queries";
import { ReturnButton, useReturn } from "../loans/return-button";
import { readableEpubOf } from "../reader/queries";
import { ReadButton } from "../reader/read-button";
import { ProgressDialog } from "../reading/progress-dialog";
import type { BookStatus } from "../reading/use-book-status";
import { useLogged } from "../reading/use-logged";
import { NewCopyPlace, useAddCopy } from "./copy-place";
import { useHoldContents } from "./hold-removal";
import { dangerItem } from "./list-row";
import type { BookDetail, CopyDetail } from "./queries";

/** The look of the one button that is not glass on the room. */
const main =
  "bg-white text-room hover:bg-white/90 hover:text-room max-md:grow max-md:px-4";

/** The head's buttons: the next thing to do, one beside it, and "…". */
export function HeadActions({
  book,
  status,
  isGoing,
  onEdit,
  onChooseCover,
  onRemove,
  removeLabel,
}: {
  book: BookDetail;
  status: BookStatus;
  /** It is about to leave the library, so nothing of it can be changed. */
  isGoing: boolean;
  onEdit: () => void;
  onChooseCover: () => void;
  /** Missing while it cannot be removed. */
  onRemove?: () => void;
  removeLabel: string;
}) {
  const { t } = useTranslation(["books", "reader", "today", "loans"]);
  const place = useRef<HTMLDivElement>(null);
  const lend = useLend(place);
  /** Keeps "It's back" in its place while it offers "Undo". */
  const [returned, setReturned] = useState<CopyDetail>();
  const [isAdding, setIsAdding] = useState(false);
  const toast = useToast();
  const { removeCopy } = useHoldContents(book);
  const add = useAddCopy(book, (copy) => {
    toast({
      message: t("house.copyAdded"),
      undo: { ms: actionTimes.undo, onClick: () => removeCopy(copy) },
    });
    focusFirst();
  });
  const [isLogging, setIsLogging] = useState(false);
  const { shown, data, choose, isSaving } = status;

  const audiobook = audiobookOf(book);
  const read = readableEpubOf(book);
  const buttons = headButtons(book, shown, {
    borrowedFrom: data?.borrowedFrom,
    ebookOpens: read !== undefined,
  });
  const first: HeadButtons["main"] = returned ? "back" : buttons.main;
  // Beside "Listen", the e-book is what the files further down do not open.
  const second = lend.isBusy
    ? "lend"
    : first === "listen" && read
      ? "read"
      : buttons.second;
  const freeCopy = book.copies.find((copy) => !copy.loan);
  const lentCopy = returned ?? book.copies[0];

  // The main button may be replaced while it has the focus, which React does
  // not report as leaving it.
  const hadFocus = useRef(false);
  const shownFirst = useRef(first);
  useLayoutEffect(() => {
    if (shownFirst.current === first) return;
    shownFirst.current = first;
    if (hadFocus.current && document.activeElement === document.body) {
      place.current?.querySelector<HTMLElement>("button, a")?.focus();
    }
  }, [first]);

  const focusFirst = () =>
    requestAnimationFrame(() => {
      if (document.activeElement !== document.body) return;
      place.current?.querySelector<HTMLElement>("button, a")?.focus();
    });
  const plain = (label: string, onClick: () => void) => (
    <Button size="big" pending={isSaving} onClick={onClick} className={main}>
      {label}
    </Button>
  );

  return (
    <div ref={place} className="flex flex-wrap items-start gap-2 md:gap-2.5">
      {/* biome-ignore lint/a11y/noStaticElementInteractions: only follows where the focus is */}
      <div
        className="contents"
        onFocus={() => {
          hadFocus.current = true;
        }}
        onBlur={() => {
          hadFocus.current = false;
        }}
      >
        {first === "back" && lentCopy && (
          <Back
            key={lentCopy.id}
            book={book.title}
            copy={lentCopy}
            onReturned={() => setReturned(lentCopy)}
            onOver={() => {
              setReturned(undefined);
              focusFirst();
            }}
          />
        )}
        {first === "listen" && audiobook && (
          <ListenButton
            book={book}
            fileId={audiobook.id}
            size="big"
            className={main}
          />
        )}
        {first === "read" && read && (
          <ReadButton fileId={read.id} size="big" className={main} />
        )}
        {/* One place for all of them, so that the button stays the same one. */}
        {first === "log" || first === "start" || first === "again"
          ? plain(
              first === "log"
                ? t("today:logPages")
                : first === "start"
                  ? t("reader:startReading")
                  : t("reader:readAgain"),
              () => (first === "log" ? setIsLogging(true) : choose("reading")),
            )
          : null}
        {first === "get" && (
          <NewCopyPlace
            open={isAdding}
            onOpenChange={setIsAdding}
            onChoose={add.add}
            trigger={
              <Button
                size="big"
                pending={isSaving || add.isPending}
                className={main}
              >
                {t("head.get")}
              </Button>
            }
          />
        )}
      </div>
      {/* Together, so that "…" never stands in a line of its own. */}
      <div className="flex min-w-0 items-start gap-2 md:gap-2.5">
        {second === "listen" && audiobook && (
          <ListenButton
            book={book}
            fileId={audiobook.id}
            variant="glass"
            size="big"
          />
        )}
        {second === "read" && read && (
          <ReadButton fileId={read.id} variant="glass" size="big" />
        )}
        {second === "lend" && !isGoing && (
          <LendButton
            lend={lend}
            book={book}
            copyId={freeCopy?.id}
            label={t("loans:lend.submit")}
            variant="secondary"
            // In a narrow window the words that may follow "Lend" take no room
            // until they do, or they would push "…" into a line of its own.
            className="h-[52px] px-6 text-base max-md:px-4 max-lg:[&_.invisible]:size-0 max-lg:[&_.invisible]:overflow-hidden"
          />
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="glass"
              size="big"
              aria-label={t("page.more")}
              className="w-[52px] px-0"
            >
              <MoreHorizontal aria-hidden size={20} />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {!isGoing && (
              <>
                <DropdownMenuItem onSelect={onEdit}>
                  {t("page.editDetails")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={onChooseCover}>
                  {t("covers.title")}
                </DropdownMenuItem>
              </>
            )}
            {onRemove && (
              <DropdownMenuItem className={dangerItem} onSelect={onRemove}>
                {removeLabel}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {isLogging && (
        <Log
          book={book}
          status={status}
          onClose={() => setIsLogging(false)}
          closeFocus={() =>
            place.current?.querySelector("button") ?? document.body
          }
        />
      )}
    </div>
  );
}

function Back({
  book,
  copy,
  onReturned,
  onOver,
}: {
  book: string;
  copy: CopyDetail;
  onReturned: () => void;
  onOver: () => void;
}) {
  const action = useReturn({
    loanId: () => fetchCopyLoanId(copy.id),
    book,
    direction: "lent",
    onReturned,
    onOver,
  });
  return (
    <div className="flex flex-col items-start gap-1">
      <ReturnButton action={action} book={book} />
      <ActionReason action={action} />
    </div>
  );
}

function Log({
  book,
  status: { shown },
  onClose,
  closeFocus,
}: {
  book: BookDetail;
  status: BookStatus;
  onClose: () => void;
  closeFocus: () => HTMLElement;
}) {
  const { page, time } = useLogged(book.id, {
    page: shown?.page ?? null,
    time: shown?.time ?? null,
  });
  return (
    <ProgressDialog
      book={{ ...book, audiobookFileId: audiobookOf(book)?.id ?? null }}
      page={page}
      time={time}
      timeOnly={audiobookOnly(book)}
      onClose={onClose}
      closeFocus={closeFocus}
    />
  );
}
