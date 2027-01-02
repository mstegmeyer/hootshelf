import {
  Bookmark,
  BookOpen,
  ChevronDown,
  CircleCheck,
  CircleDashed,
  CircleStop,
} from "lucide-react";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import type { BookDetail } from "../books/queries";
import { type BookStatus, statuses } from "./use-book-status";
import { useReopen } from "./use-reopen";

const statusIcons = {
  want: Bookmark,
  reading: BookOpen,
  read: CircleCheck,
  abandoned: CircleStop,
};

/** Your status as one button; a press lists the statuses. */
export function StatusButton({
  book,
  status: {
    shown,
    status,
    isSaving,
    isMenuOpen: open,
    setIsMenuOpen: setOpen,
    button,
    row,
    choose,
    clear,
  },
}: {
  book: BookDetail;
  status: BookStatus;
}) {
  const { t } = useTranslation(["reading", "reader", "books"]);
  const reopen = useReopen(book, shown);
  const isCleared = useRef(false);
  const name = status ? t(`statuses.${status}`) : t("book.notSet");
  const Icon = status ? statusIcons[status] : CircleDashed;
  return (
    <DropdownMenu
      open={open}
      onOpenChange={(next) => setOpen(next && !isSaving)}
    >
      <DropdownMenuTrigger asChild>
        <Button
          ref={button}
          variant="glass"
          size="small"
          pending={isSaving}
          aria-label={t("books:head.status", { status: name })}
        >
          <Icon aria-hidden size={16} />
          {name}
          <ChevronDown aria-hidden size={16} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        // To the "Undo" of the clearing, not back to the button, whose next
        // press would set a status.
        onCloseAutoFocus={(event) => {
          if (!isCleared.current) return;
          isCleared.current = false;
          event.preventDefault();
          row.current?.querySelector("button")?.focus();
        }}
      >
        <DropdownMenuRadioGroup value={shown?.status ?? ""}>
          {statuses.map((value) => (
            <DropdownMenuRadioItem
              key={value}
              value={value}
              disabled={value === "abandoned" && shown?.status === "read"}
              onSelect={() => choose(value)}
              className="data-disabled:opacity-50"
            >
              {value === "reading" && shown?.status === "read"
                ? t("reader:readAgain")
                : t(`statuses.${value}`)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        {shown && (
          <>
            <DropdownMenuSeparator />
            {shown.status === "read" && (
              <DropdownMenuItem onSelect={reopen}>
                {t("book.notFinished")}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem
              onSelect={() => {
                isCleared.current = true;
                clear();
              }}
            >
              {t("book.clear")}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
