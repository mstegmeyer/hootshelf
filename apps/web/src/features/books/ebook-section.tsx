import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Smartphone } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, buttonVariants } from "../../components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogTrigger,
} from "../../components/ui/dialog";
import { FormError } from "../../components/ui/field";
import { useToast } from "../../components/ui/toast";
import { ApiError } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { useErrorMessage } from "../../lib/use-error-message";
import {
  cancelRememberedUpload,
  ebookFingerprint,
  forgetUpload,
  type Progress,
  uploadEbook,
} from "../uploads/upload";
import { UploadError } from "../uploads/upload-error";
import { UploadProgress } from "../uploads/upload-progress";
import { ebookTypes } from "./add-book-upload";
import {
  attachUpload,
  type BookDetail,
  type FileDetail,
  refreshCatalogue,
  removeFile,
} from "./queries";

const rowButton =
  "h-11 rounded-[10px] px-3.5 text-[15px] md:h-9 md:rounded-lg md:text-sm";

/** Removal stands apart from the row's main action, in the danger colour. */
export const removeButton = "ml-3 h-11 text-[15px] md:h-9 md:text-sm";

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
  const input = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController>(null);
  const printRef = useRef<string | undefined>(undefined);
  const [progress, setProgress] = useState<Progress>();
  const [replacing, setReplacing] = useState<File>();
  const files = ebookFilesOf(book);
  const upload = useMutation({
    mutationFn: async ({ file, replace }: { file: File; replace: boolean }) => {
      const controller = new AbortController();
      abort.current = controller;
      printRef.current = ebookFingerprint(file);
      try {
        const id = await uploadEbook(file, {
          signal: controller.signal,
          onProgress: setProgress,
        });
        await attachUpload(book.id, id, replace);
        return id;
      } finally {
        abort.current = null;
        setProgress(undefined);
      }
    },
    onSuccess: async (id) => {
      forgetUpload(id);
      setReplacing(undefined);
      await refreshCatalogue(queryClient);
    },
    // A file the server refused is not sent again.
    onError: async (error) => {
      if (error instanceof ApiError) {
        await cancelRememberedUpload(printRef.current);
      }
    },
  });

  const cancel = () => {
    abort.current?.abort();
    void cancelRememberedUpload(printRef.current);
  };
  useEffect(
    () => () => {
      if (!abort.current) return;
      abort.current.abort();
      void cancelRememberedUpload(printRef.current);
    },
    [],
  );

  const error =
    upload.error && upload.error.name !== "AbortError" ? upload.error : null;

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
      {!replacing && progress && (
        <UploadProgress
          file={progress.file}
          count={progress.count}
          sent={progress.sent}
          total={progress.total}
          onCancel={cancel}
        />
      )}
      {!replacing && <UploadError kind="ebook" error={error} />}
      <Dialog
        open={replacing !== undefined}
        onOpenChange={(open) => {
          if (!open) {
            if (abort.current) cancel();
            setReplacing(undefined);
          }
        }}
      >
        <DialogContent
          title={t("upload.replaceTitle", {
            format: replacing ? formatOf(replacing).toUpperCase() : "",
          })}
          closeLabel={t("common:form.cancel")}
        >
          <p className="text-sm">{t("upload.replaceText")}</p>
          {progress && (
            <UploadProgress
              file={progress.file}
              count={progress.count}
              sent={progress.sent}
              total={progress.total}
              onCancel={cancel}
            />
          )}
          <UploadError kind="ebook" error={error} />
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
 * files the page offers the upload in its line of what is missing instead.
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
  const { t } = useTranslation("books");
  const format = useFormat();
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2.5 border-border border-t px-3.5 py-3 first:border-t-0 md:px-4 md:py-3.5">
      <Smartphone
        aria-hidden
        size={22}
        strokeWidth={1.75}
        className="shrink-0 text-ink-muted"
      />
      <div className="flex min-w-0 flex-[1_1_220px] flex-col gap-0.5">
        <span className="font-semibold text-[15px] leading-5 md:text-sm">
          {t("ebook.file", {
            format: file.format.toUpperCase(),
            size: format.fileSize(file.size),
          })}
        </span>
        <span className="text-[13px] text-ink-muted leading-[18px] [overflow-wrap:anywhere]">
          {file.path}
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
        {!file.missing && file.url && (
          <a
            href={file.url}
            download
            className={cn(buttonVariants({ variant: "secondary" }), rowButton)}
          >
            {t("ebook.download")}
          </a>
        )}
        <RemoveFileDialog book={book} file={file} />
      </div>
    </li>
  );
}

function RemoveFileDialog({
  book,
  file,
}: {
  book: BookDetail;
  file: FileDetail;
}) {
  const { t } = useTranslation(["books", "common"]);
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const remove = useMutation({
    mutationFn: () => removeFile(file.id),
    onSuccess: async ({ bookKept }) => {
      if (!bookKept) await navigate({ to: "/library", replace: true });
      toast({
        message: bookKept
          ? t("ebook.removed")
          : t("copies.removedBook", { title: book.title }),
      });
      await refreshCatalogue(queryClient);
      setOpen(false);
    },
  });
  const last = book.copies.length === 0 && book.files.length === 1;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="danger" className={removeButton}>
          {file.missing ? t("ebook.removeMissing") : t("ebook.remove")}
        </Button>
      </DialogTrigger>
      <DialogContent
        title={file.missing ? t("ebook.missingTitle") : t("ebook.removeTitle")}
        closeLabel={t("common:form.cancel")}
      >
        <p className="text-sm">
          {file.missing
            ? t("ebook.missingText")
            : last
              ? t("ebook.removeLast")
              : t("ebook.removeText")}
        </p>
        <FormError>
          {remove.error ? errorMessage(remove.error) : undefined}
        </FormError>
        <DialogFooter>
          <Button
            variant="dangerSolid"
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
          >
            {file.missing ? t("ebook.removeMissing") : t("ebook.removeSubmit")}
          </Button>
          <DialogClose asChild>
            <Button variant="secondary">{t("common:form.cancel")}</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
