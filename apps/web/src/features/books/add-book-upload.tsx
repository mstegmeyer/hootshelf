import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Field } from "../../components/ui/field";
import { ApiError } from "../../lib/api";
import { type StagedEbook, stage } from "../uploads/queries";
import { ebookFingerprint, uploadEbook } from "../uploads/upload";
import { UploadError } from "../uploads/upload-error";
import { UploadProgress } from "../uploads/upload-progress";
import { useChunkedUpload } from "../uploads/use-chunked-upload";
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
  onChoose,
  onNotRight,
  onOpenBook,
  children,
}: {
  staged: StagedEbook | undefined;
  onStaged: (staged: StagedEbook) => void;
  /** A file was picked: whatever the tab said about the one before goes. */
  onChoose?: () => void;
  onNotRight: (candidate: Candidate) => void;
  onOpenBook: () => void;
  /** The add buttons for the book the file describes. */
  children: (candidate: Candidate) => ReactNode;
}) {
  const { t } = useTranslation("books");
  const upload = useChunkedUpload({
    fingerprint: ebookFingerprint,
    upload: uploadEbook,
    finish: async (id) => {
      const found = await stage(id);
      if (found.kind !== "ebook") {
        throw new ApiError(400, "unsupported_file", "Not an e-book");
      }
      return found;
    },
    onSuccess: onStaged,
  });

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
          if (!file) return;
          onChoose?.();
          upload.mutate(file);
        }}
        className="h-auto border-0 px-0 py-1 text-[13px]"
      />
      {upload.progress && (
        <UploadProgress
          file={upload.progress.file}
          count={upload.progress.count}
          sent={upload.progress.sent}
          total={upload.progress.total}
          onCancel={upload.cancel}
        />
      )}
      {upload.isPending && !upload.progress && (
        <p role="status" className="text-ink-muted text-sm">
          {t("upload.reading")}
        </p>
      )}
      <UploadError kind="ebook" error={upload.error} onOpenBook={onOpenBook} />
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
