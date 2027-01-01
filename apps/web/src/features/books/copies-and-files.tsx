import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import { cn } from "../../lib/cn";
import {
  AddAudiobookDialog,
  AudiobookRow,
} from "../audiobooks/audiobook-section";
import { audiobookOf } from "../audiobooks/queries";
import { BookLoans } from "../loans/book-loans";
import { AddCopyDialog } from "./copy-dialogs";
import { CopyRow } from "./copy-row";
import { EbookRow, ebookFilesOf, useEbookUpload } from "./ebook-section";
import { useLastToGo } from "./hold-removal";
import type { BookDetail } from "./queries";
import { sectionTitle } from "./section-title";

/** The book's copies and files in one list, with "Add" for more of them. */
export function CopiesAndFiles({ book }: { book: BookDetail }) {
  const { t } = useTranslation(["books", "audiobooks"]);
  const ebookUpload = useEbookUpload(book);
  const isGoing = useLastToGo(book) !== undefined;
  const [dialog, setDialog] = useState<"copy" | "audiobook">();
  const close = () => setDialog(undefined);
  const ebooks = ebookFilesOf(book);
  const audiobook = audiobookOf(book);

  return (
    <section
      aria-labelledby="contents-title"
      className="flex flex-col gap-2 md:gap-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="contents-title" className={sectionTitle}>
          {t("contents.title")}
        </h2>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="secondary"
              size="small"
              className={cn(isGoing && "invisible")}
            >
              {t("contents.add")}
              <ChevronDown aria-hidden size={16} />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setDialog("copy")}>
              {t("copies.add")}
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={ebookUpload.pending}
              onSelect={ebookUpload.pick}
            >
              {ebookUpload.pending ? t("ebook.uploading") : t("ebook.add")}
            </DropdownMenuItem>
            {!audiobook && (
              <DropdownMenuItem onSelect={() => setDialog("audiobook")}>
                {t("audiobooks:section.add")}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {ebookUpload.panel}
      {(book.copies.length > 0 || book.files.length > 0) && (
        <ul className="rounded-xl border border-border bg-surface">
          {book.copies.map((copy) => (
            <CopyRow key={copy.id} book={book} copy={copy} />
          ))}
          {ebooks.map((file) => (
            <EbookRow
              key={file.id}
              book={book}
              file={file}
              upload={ebookUpload}
              showRead={ebooks.length > 1}
            />
          ))}
          {audiobook && (
            <AudiobookRow key={audiobook.id} book={book} file={audiobook} />
          )}
        </ul>
      )}
      <BookLoans bookId={book.id} />
      {dialog === "copy" && <AddCopyDialog book={book} onClose={close} />}
      {dialog === "audiobook" && (
        <AddAudiobookDialog book={book} onClose={close} />
      )}
    </section>
  );
}
