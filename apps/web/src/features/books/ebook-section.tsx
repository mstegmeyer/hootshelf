import { useQueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, buttonVariants, rowButton } from "../../components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
} from "../../components/ui/dialog";
import { DropdownMenuItem } from "../../components/ui/dropdown-menu";
import { useToast } from "../../components/ui/toast";
import { cn } from "../../lib/cn";
import { fileName } from "../../lib/file-name";
import { useFormat } from "../../lib/format";
import { isReadableEpub } from "../reader/queries";
import { ReadButton } from "../reader/read-button";
import { ebookFingerprint, forgetUpload, uploadEbook } from "../uploads/upload";
import { UploadError } from "../uploads/upload-error";
import { UploadProgress } from "../uploads/upload-progress";
import { useChunkedUpload } from "../uploads/use-chunked-upload";
import { ebookTypes } from "./add-book-upload";
import { useHoldContents } from "./hold-removal";
import { dangerItem, ListRow, rowDetail } from "./list-row";
import {
  attachUpload,
  type BookDetail,
  ebookUploadKey,
  type FileDetail,
  refreshCatalogue,
} from "./queries";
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
 * `panel` holds the chooser, the progress, any error and the question
 * before a file replaces one of the same format.
 */
export function useEbookUpload(book: BookDetail) {
  const { t } = useTranslation(["books", "common"]);
  const queryClient = useQueryClient();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [replacing, setReplacing] = useState<File>();
  const files = ebookFilesOf(book);
  const upload = useChunkedUpload({
    mutationKey: ebookUploadKey(book.id),
    fingerprint: ({ file }: { file: File; replace: boolean }) =>
      ebookFingerprint(file),
    upload: ({ file }, options) => uploadEbook(file, options),
    finish: async (id, { replace }) => {
      await attachUpload(book.id, id, replace);
      return id;
    },
    onSuccess: async (id, { file, replace }) => {
      forgetUpload(id);
      setReplacing(undefined);
      toast({
        message: t(replace ? "upload.replaced" : "upload.added", {
          format: formatOf(file).toUpperCase(),
        }),
      });
      await refreshCatalogue(queryClient);
    },
  });

  const choose = (file: File) => {
    if (files.some((f) => f.format === formatOf(file))) {
      setReplacing(file);
    } else {
      upload.mutate({ file, replace: false });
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
      {!replacing && upload.progress && (
        <UploadProgress
          file={upload.progress.file}
          count={upload.progress.count}
          sent={upload.progress.sent}
          total={upload.progress.total}
          onCancel={upload.cancel}
        />
      )}
      {!replacing && <UploadError kind="ebook" error={upload.error} />}
      <Dialog
        open={replacing !== undefined}
        onOpenChange={(open) => {
          if (!open) {
            upload.cancel();
            setReplacing(undefined);
          }
        }}
      >
        <DialogContent
          title={t("upload.replaceTitle", {
            format: replacing ? formatOf(replacing).toUpperCase() : "",
          })}
        >
          <p className="text-sm">{t("upload.replaceText")}</p>
          {upload.progress && (
            <UploadProgress
              file={upload.progress.file}
              count={upload.progress.count}
              sent={upload.progress.sent}
              total={upload.progress.total}
              onCancel={upload.cancel}
            />
          )}
          <UploadError kind="ebook" error={upload.error} />
          <DialogFooter>
            <Button
              pending={upload.isPending}
              onClick={() =>
                replacing && upload.mutate({ file: replacing, replace: true })
              }
            >
              {t("upload.replace")}
            </Button>
            <DialogClose asChild>
              <Button variant="secondary">{t("common:form.cancel")}</Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );

  return {
    pick: () => input.current?.click(),
    pending: upload.isPending,
    panel,
  };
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
              className={rowButton}
            />
          ) : (
            url && (
              <a
                href={url}
                download
                className={cn(
                  buttonVariants({ variant: "secondary" }),
                  rowButton,
                )}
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
