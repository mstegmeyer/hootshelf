import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { FileButton } from "../../components/ui/file-button";
import { ApiError } from "../../lib/api";
import { sessionQuery } from "../../lib/session";
import { type StagedEbook, stage } from "../uploads/queries";
import { ebookFingerprint, uploadEbook } from "../uploads/upload";
import { UploadError } from "../uploads/upload-error";
import { UploadProgress } from "../uploads/upload-progress";
import { useChunkedUpload } from "../uploads/use-chunked-upload";
import { CandidateCard, type CandidateCover } from "./add-book-lookup";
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
  coverOf,
  children,
}: {
  staged: StagedEbook | undefined;
  onStaged: (staged: StagedEbook) => void;
  /** A file was picked: whatever the tab said about the one before goes. */
  onChoose?: () => void;
  onNotRight: (candidate: Candidate) => void;
  onOpenBook: () => void;
  coverOf: (candidate: Candidate) => CandidateCover;
  /** The add buttons for the book the file describes. */
  children: (candidate: Candidate) => ReactNode;
}) {
  const { t } = useTranslation("books");
  const [chosen, setChosen] = useState<string>();
  const { data: session } = useQuery(sessionQuery);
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
      <FileButton
        label={t("upload.choose")}
        hint={t("upload.hint")}
        accept={ebookTypes}
        disabled={upload.isPending}
        fileName={chosen}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          setChosen(file.name);
          onChoose?.();
          upload.mutate(file);
        }}
      />
      {session?.user.role === "admin" && (
        <p className="-mt-3 text-ink-muted text-sm">
          <Link to="/settings/import-ebooks" onClick={onOpenBook}>
            {t("upload.folder")}
          </Link>
        </p>
      )}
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
                cover={coverOf(staged.candidate)}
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
