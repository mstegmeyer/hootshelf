import { Download } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, buttonVariants } from "../../components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
} from "../../components/ui/dialog";
import { DropdownMenuItem } from "../../components/ui/dropdown-menu";
import { cn } from "../../lib/cn";
import { fileName } from "../../lib/file-name";
import { useFormat } from "../../lib/format";
import { isReadableEpub } from "../reader/queries";
import { ReadButton } from "../reader/read-button";
import { startUpload, useUploadRuns } from "../uploads/upload-runs";
import { ebookTypes } from "./add-book-upload";
import { useHoldContents } from "./hold-removal";
import { dangerItem, ListRow, rowDetail } from "./list-row";
import type { BookDetail, FileDetail } from "./queries";
import { heldFile } from "./removal";
import { RemoveFileDialog } from "./remove-file-dialog";

/** The e-book files; an audiobook is the audiobook section's. */
export const ebookFilesOf = (book: BookDetail) =>
  book.files.filter((file) => file.format === "epub" || file.format === "pdf");

const formatOf = (file: File) =>
  file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf"
    ? "pdf"
    : "epub";

export type EbookUpload = ReturnType<typeof useEbookUpload>;

/**
 * Uploading an e-book file to the book: `pick` opens the file chooser, and
 * `panel` holds the chooser and the question before a file replaces one of the
 * same format. The upload itself runs on in its own row.
 */
export function useEbookUpload(
  book: BookDetail,
  closeFocus: () => HTMLElement | null,
) {
  const { t } = useTranslation(["books", "uploads", "audiobooks"]);
  const input = useRef<HTMLInputElement>(null);
  const [replacing, setReplacing] = useState<File>();
  const files = ebookFilesOf(book);
  const pending = useUploadRuns().some(
    (run) =>
      run.bookId === book.id && run.kind === "ebook" && run.state === "running",
  );

  const upload = (file: File, replaces?: string) =>
    startUpload({
      kind: "ebook",
      files: [file],
      book: { id: book.id, title: book.title, replaces },
    });

  const choose = (file: File) => {
    if (files.some((f) => f.format === formatOf(file))) {
      setReplacing(file);
    } else {
      upload(file);
    }
  };

  const panel = (
    <>
      <input
        ref={input}
        type="file"
        accept={ebookTypes}
        aria-label={t("ebook.upload")}
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) choose(file);
        }}
      />
      <Dialog
        open={replacing !== undefined}
        onOpenChange={(open) => !open && setReplacing(undefined)}
      >
        <DialogContent
          title={t("uploads:replace.ebook", {
            format: replacing ? formatOf(replacing).toUpperCase() : "",
            title: book.title,
          })}
          closeFocus={closeFocus}
        >
          <p className="text-sm">{t("upload.replaceText")}</p>
          <DialogFooter>
            <Button
              onClick={() => {
                if (replacing) {
                  const format = formatOf(replacing);
                  upload(replacing, files.find((f) => f.format === format)?.id);
                }
                setReplacing(undefined);
              }}
            >
              {t("audiobooks:section.replace")}
            </Button>
            <DialogClose asChild>
              <Button variant="secondary">{t("uploads:replace.keep")}</Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );

  return { pick: () => input.current?.click(), pending, panel };
}

/**
 * An e-book file. The page's header opens the book; the row does it instead
 * of downloading only when the book has several e-book files.
 */
export function EbookRow({
  book,
  file,
  upload,
  showRead,
}: {
  book: BookDetail;
  file: FileDetail;
  upload: EbookUpload;
  showRead: boolean;
}) {
  const { t } = useTranslation(["books", "reader"]);
  const format = useFormat();
  const [removing, setRemoving] = useState(false);
  const { heldLabel, mustStay, removeMissingFile } = useHoldContents(book);
  const held = heldFile(file.id);
  const last = book.copies.length === 0 && book.files.length === 1;
  const read = showRead && isReadableEpub(file);
  const url = file.missing ? null : file.url;

  return (
    <>
      <ListRow
        held={{ key: held, label: heldLabel(held, t("ebook.missingRemoved")) }}
        format="ebook"
        name={t("ebook.name", { format: file.format.toUpperCase() })}
        action={
          read ? (
            <ReadButton
              fileId={file.id}
              variant="secondary"
              label={t("reader:read")}
              showIcon={false}
              size="small"
            />
          ) : (
            url && (
              <a
                href={url}
                download
                className={buttonVariants({
                  variant: "secondary",
                  size: "small",
                })}
              >
                <Download aria-hidden size={16} />
                {t("ebook.download")}
              </a>
            )
          )
        }
        menu={
          <>
            {read && url && (
              <DropdownMenuItem asChild>
                <a href={url} download>
                  {t("ebook.download")}
                </a>
              </DropdownMenuItem>
            )}
            <DropdownMenuItem disabled={upload.pending} onSelect={upload.pick}>
              {t("contents.newVersion")}
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={mustStay(held)}
              className={dangerItem}
              onSelect={() =>
                file.missing ? removeMissingFile(file) : setRemoving(true)
              }
            >
              {file.missing ? t("ebook.removeMissing") : t("ebook.remove")}
            </DropdownMenuItem>
          </>
        }
      >
        <span className={rowDetail}>{format.fileSize(file.size)}</span>
        <span
          title={file.path}
          className={cn(rowDetail, "[overflow-wrap:anywhere]")}
        >
          {fileName(file.path)}
        </span>
        {file.missing && (
          <span className="font-medium text-[13px] text-danger leading-[18px]">
            {t("ebook.missing")}
          </span>
        )}
        {file.isProtected && (
          <span className={rowDetail}>{t("ebook.protected")}</span>
        )}
      </ListRow>
      {removing && (
        <RemoveFileDialog
          book={book}
          file={file}
          onClose={() => setRemoving(false)}
          title={t("ebook.removeTitle")}
          text={last ? t("ebook.removeLast") : t("ebook.removeText")}
          submit={t("ebook.removeSubmit")}
        />
      )}
    </>
  );
}
