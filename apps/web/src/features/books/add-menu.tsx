import { type AddOption, addOptions } from "@hootshelf/core";
import { ChevronDown } from "lucide-react";
import { type RefObject, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import { cn } from "../../lib/cn";
import { NewCopyPlace } from "./copy-place";
import type { BookDetail } from "./queries";

/** "Add": what the book lacks, and further copies. */
export function AddMenu({
  ref,
  book,
  ebook,
  audiobook,
  hidden,
  isAddingCopy,
  onCopy,
}: {
  ref: RefObject<HTMLButtonElement | null>;
  book: BookDetail;
  ebook: { pick: () => void; pending: boolean };
  audiobook: { pick: () => void; pending: boolean };
  hidden: boolean;
  /** A copy is being made: nothing else can be added until it is there. */
  isAddingCopy: boolean;
  onCopy: (locationId: string | null) => void;
}) {
  const { t } = useTranslation("books");
  const [isOpen, setOpen] = useState(false);
  const [isPlacing, setPlacing] = useState(false);
  /** The tree takes the focus the closing menu would give back. */
  const toTree = useRef(false);
  const items: Record<
    AddOption,
    { label: string; onSelect: () => void; disabled?: boolean }
  > = {
    ebook: {
      label: ebook.pending ? t("ebook.uploading") : t("house.ebook"),
      onSelect: ebook.pick,
      disabled: ebook.pending,
    },
    audiobook: {
      label: t("house.audiobook"),
      onSelect: audiobook.pick,
      disabled: audiobook.pending,
    },
    copy: { label: t("house.copy"), onSelect: () => place() },
    anotherCopy: { label: t("house.anotherCopy"), onSelect: () => place() },
  };
  const place = () => {
    toTree.current = true;
    setPlacing(true);
  };

  return (
    <span className={cn("relative", hidden && "invisible")}>
      <DropdownMenu
        open={isOpen}
        onOpenChange={(next) => setOpen(next && !isAddingCopy)}
      >
        <DropdownMenuTrigger asChild>
          <Button
            ref={ref}
            variant="secondary"
            size="small"
            pending={isAddingCopy}
          >
            {t("contents.add")}
            <ChevronDown aria-hidden size={16} />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          onCloseAutoFocus={(event) => {
            if (toTree.current) event.preventDefault();
            toTree.current = false;
          }}
        >
          {addOptions(book).map((option) => (
            <DropdownMenuItem
              key={option}
              disabled={items[option].disabled}
              onSelect={items[option].onSelect}
            >
              {items[option].label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <NewCopyPlace
        open={isPlacing}
        onOpenChange={setPlacing}
        onChoose={onCopy}
        closeFocus={() => ref.current}
        trigger={
          <span aria-hidden className="pointer-events-none absolute inset-0" />
        }
      />
    </span>
  );
}
