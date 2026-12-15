import { useMutation } from "@tanstack/react-query";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Field } from "../../components/ui/field";
import { ApiError } from "../../lib/api";
import { type StagedEbook, stage } from "../uploads/queries";
import {
  cancelRememberedUpload,
  ebookFingerprint,
  type Progress,
  uploadEbook,
} from "../uploads/upload";
import { UploadError } from "../uploads/upload-error";
import { UploadProgress } from "../uploads/upload-progress";
import { CandidateCard } from "./add-book-lookup";
import type { Candidate } from "./queries";

export const ebookTypes = ".epub,.pdf,application/epub+zip,application/pdf";

/**
 * "Upload e-book": reads an EPUB and shows what it says about the book; for
 * a PDF, or an EPUB without a title, the other tabs identify the book.
 */
export function EbookUpload({
  staged,
  onStaged,
  onNotRight,
  onOpenBook,
  children,
}: {
  staged: StagedEbook | undefined;
  onStaged: (staged: StagedEbook) => void;
  onNotRight: (candidate: Candidate) => void;
  onOpenBook: () => void;
  /** The add buttons for the book the file describes. */
  children: (candidate: Candidate) => ReactNode;
}) {
  const { t } = useTranslation("books");
  const abort = useRef<AbortController>(null);
  const printRef = useRef<string | undefined>(undefined);
  const [progress, setProgress] = useState<Progress>();
  const upload = useMutation({
    mutationFn: async (file: File) => {
      const controller = new AbortController();
      abort.current = controller;
      printRef.current = ebookFingerprint(file);
      try {
        const id = await uploadEbook(file, {
          signal: controller.signal,
          onProgress: setProgress,
        });
        setProgress(undefined);
        const found = await stage(id);
        if (found.kind !== "ebook") {
          throw new ApiError(400, "unsupported_file", "Not an e-book");
        }
        return found;
      } finally {
        abort.current = null;
        setProgress(undefined);
      }
    },
    onSuccess: onStaged,
    // A file the server refused, such as one the library has, goes.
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
  // Closing the dialog, or leaving the tab, cancels an upload that runs.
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

  return (
    <div className="flex flex-col gap-5">
      <Field
        label={t("upload.choose")}
        hint={t("upload.hint")}
        type="file"
        accept={ebookTypes}
        disabled={upload.isPending}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) upload.mutate(file);
        }}
        className="h-auto border-0 px-0 py-1 text-[13px]"
      />
      {progress && (
        <UploadProgress
          file={progress.file}
          count={progress.count}
          sent={progress.sent}
          total={progress.total}
          onCancel={cancel}
        />
      )}
      {upload.isPending && !progress && (
        <p role="status" className="text-ink-muted text-sm">
          {t("upload.reading")}
        </p>
      )}
      <UploadError kind="ebook" error={error} onOpenBook={onOpenBook} />
      {staged && !upload.isPending && (
        <>
          {staged.isProtected && (
            <p className="rounded-xl bg-sidebar px-3.5 py-3 text-ink-nav text-sm leading-5">
              {t("upload.protected")}
            </p>
          )}
          {staged.candidate ? (
            <>
              <CandidateCard
                candidate={staged.candidate}
                imageUrl={staged.coverUrl ?? staged.candidate.coverPreviewUrl}
                onNotRight={onNotRight}
              />
              {children(staged.candidate)}
            </>
          ) : (
            <p className="text-sm">{t("upload.identify")}</p>
          )}
        </>
      )}
    </div>
  );
}
