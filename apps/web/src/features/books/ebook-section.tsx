import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, buttonVariants, rowButton } from "../../components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
} from "../../components/ui/dialog";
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
import { FormatIcon } from "./format-icon";
import {
  attachUpload,
  type BookDetail,
  type FileDetail,
  refreshCatalogue,
} from "./queries";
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
 * before a file replaces one of the same format. The page keeps it, so an
 * upload goes on when the e-book section first appears.
 */
export function useEbookUpload(book: BookDetail) {
  const { t } = useTranslation(["books", "common"]);
  const queryClient = useQueryClient();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [replacing, setReplacing] = useState<File>();
  const files = ebookFilesOf(book);
  const upload = useChunkedUpload({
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
              disabled={upload.isPending}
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
 * The book's e-book files, with upload, download and removal. Without
 * files the page offers the upload as "Add e-book" instead.
 */
export function EbookSection({
  book,
  upload,
  titleClass,
}: {
  book: BookDetail;
  upload: EbookUpload;
  titleClass: string;
}) {
  const { t } = useTranslation("books");
  const files = ebookFilesOf(book);
  if (files.length === 0) return null;

  return (
    <section
      aria-labelledby="ebook-title"
      className="flex flex-col gap-2 md:gap-3"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="ebook-title" className={titleClass}>
          {t("ebook.title")}
        </h2>
        <button
          type="button"
          disabled={upload.pending}
          onClick={upload.pick}
          className="h-11 cursor-pointer px-2 font-semibold text-accent text-sm hover:text-accent-hover disabled:opacity-60 md:h-[34px]"
        >
          {upload.pending ? t("ebook.uploading") : t("ebook.upload")}
        </button>
      </div>
      {upload.panel}
      <ul className="rounded-xl border border-border bg-surface">
        {files.map((file) => (
          <FileRow key={file.id} book={book} file={file} />
        ))}
      </ul>
    </section>
  );
}

function FileRow({ book, file }: { book: BookDetail; file: FileDetail }) {
  const { t } = useTranslation(["books", "reader"]);
  const format = useFormat();
  const last = book.copies.length === 0 && book.files.length === 1;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2.5 border-border border-t px-3.5 py-3 first:border-t-0 md:px-4 md:py-3.5">
      <FormatIcon
        format="ebook"
        size={22}
        strokeWidth={1.75}
        className="text-ink-muted"
      />
      <div className="flex min-w-0 flex-[1_1_220px] flex-col gap-0.5">
        <span className="font-semibold text-[15px] leading-5 md:text-sm">
          {t("ebook.file", {
            format: file.format.toUpperCase(),
            size: format.fileSize(file.size),
          })}
        </span>
        <span
          title={file.path}
          className="text-[13px] text-ink-muted leading-[18px] [overflow-wrap:anywhere]"
        >
          {fileName(file.path)}
        </span>
        {file.missing && (
          <span className="font-medium text-[13px] text-danger leading-[18px]">
            {t("ebook.missing")}
          </span>
        )}
        {file.isProtected && (
          <span className="text-[13px] text-ink-muted leading-[18px]">
            {t("ebook.protected")}
          </span>
        )}
      </div>
      <div className="flex items-center gap-2">
        {isReadableEpub(file) && (
          <ReadButton
            bookId={book.id}
            fileId={file.id}
            variant="primary"
            label={t("reader:read")}
            showIcon={false}
            className={rowButton}
          />
        )}
        {!file.missing && file.url && (
          <a
            href={file.url}
            download
            className={cn(buttonVariants({ variant: "secondary" }), rowButton)}
          >
            {t("ebook.download")}
          </a>
        )}
        <RemoveFileDialog
          book={book}
          file={file}
          trigger={file.missing ? t("ebook.removeMissing") : t("ebook.remove")}
          title={
            file.missing ? t("ebook.missingTitle") : t("ebook.removeTitle")
          }
          text={
            file.missing
              ? t("ebook.missingText")
              : last
                ? t("ebook.removeLast")
                : t("ebook.removeText")
          }
          submit={
            file.missing ? t("ebook.removeMissing") : t("ebook.removeSubmit")
          }
        />
      </div>
    </li>
  );
}
