import { useMutation, useQuery } from "@tanstack/react-query";
import { Headphones } from "lucide-react";
import { type ReactNode, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  Button,
  PlainButton,
  ringOverRowIcon,
} from "../../components/ui/button";
import { ApiError } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { BookCover } from "../books/book-cover";
import {
  importQuery,
  stage as readUpload,
  type Staged,
  type StagedAudiobook,
  stageImport,
} from "../uploads/queries";
import {
  audiobookFingerprint,
  audioTypes,
  uploadAudiobook,
} from "../uploads/upload";
import { UploadError } from "../uploads/upload-error";
import { UploadProgress } from "../uploads/upload-progress";
import { useChunkedUpload } from "../uploads/use-chunked-upload";

/** The audiobook an upload holds; audio files never make an e-book. */
function audiobook(staged: Staged): StagedAudiobook {
  if (staged.kind !== "audiobook") {
    throw new ApiError(400, "unsupported_file", "Not an audiobook");
  }
  return staged;
}

/** The ways to bring an audiobook in; each ends in a staged audiobook. */
export function AddAudiobook({
  onStaged,
  onChoose,
  onFiles,
  onOpenBook,
  children,
}: {
  onStaged: (staged: StagedAudiobook) => void;
  /** Files or an import entry were picked: the one before is cleared. */
  onChoose?: () => void;
  /** Takes the chosen files, in place of uploading them here. */
  onFiles?: (files: File[]) => void;
  onOpenBook?: () => void;
  /**
   * Stands above the import folder's list, which loads late: below it, it
   * would move away under a finger already pressing it.
   */
  children?: ReactNode;
}) {
  const { t } = useTranslation(["audiobooks", "uploads"]);
  const format = useFormat();
  const { data: items } = useQuery(importQuery);
  const filesInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const stage = useMutation({
    mutationFn: async (name: string) => audiobook(await stageImport(name)),
    onSuccess: onStaged,
  });
  const upload = useChunkedUpload({
    fingerprint: audiobookFingerprint,
    upload: uploadAudiobook,
    finish: async (id) => audiobook(await readUpload(id)),
    onSuccess: onStaged,
  });

  const choose = (input: HTMLInputElement) => {
    const files = [...(input.files ?? [])];
    input.value = "";
    if (files.length === 0) return;
    onChoose?.();
    if (onFiles) onFiles(files);
    else upload.mutate(files);
  };
  const busy = stage.isPending || upload.isPending;
  const error = upload.error ?? stage.error;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            blocked={busy}
            onClick={() => filesInput.current?.click()}
          >
            {t("add.chooseFiles")}
          </Button>
          <Button
            variant="secondary"
            blocked={busy}
            onClick={() => folderInput.current?.click()}
          >
            {t("add.chooseFolder")}
          </Button>
        </div>
        <p className="text-[13px] text-ink-muted leading-[18px]">
          {t("add.hint")}
        </p>
        <input
          ref={filesInput}
          type="file"
          multiple
          accept={audioTypes}
          aria-label={t("add.chooseFiles")}
          hidden
          onChange={(event) => choose(event.target)}
        />
        <input
          ref={folderInput}
          type="file"
          multiple
          aria-label={t("add.chooseFolder")}
          hidden
          {...{ webkitdirectory: "" }}
          onChange={(event) => choose(event.target)}
        />
        {children}
      </div>
      {upload.continued && (
        <p role="status" className="text-ink-muted text-sm">
          {t("uploads:continuing")}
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
      <div className="flex flex-col gap-2">
        <h4 className="font-semibold text-[13px] leading-[18px]">
          {t("add.fromImport")}
        </h4>
        {items?.length === 0 && (
          <p className="text-[13px] text-ink-muted leading-[18px]">
            {t("add.importEmpty")}
          </p>
        )}
        {items && items.length > 0 && (
          <ul className="rounded-xl border border-border bg-surface">
            {items.map((item) => (
              <li
                key={item.name}
                className="border-border border-t first:border-t-0"
              >
                <PlainButton
                  pending={stage.isPending && stage.variables === item.name}
                  blocked={busy}
                  onClick={() => {
                    onChoose?.();
                    stage.mutate(item.name);
                  }}
                  className={cn(
                    "flex w-full cursor-pointer items-center gap-3 px-3.5 py-3 text-left hover:bg-raised",
                    ringOverRowIcon,
                  )}
                >
                  <Headphones
                    aria-hidden
                    size={20}
                    strokeWidth={1.75}
                    className="shrink-0 text-ink-muted"
                  />
                  <span className="flex min-w-0 flex-col">
                    <span className="font-semibold text-sm [overflow-wrap:anywhere]">
                      {item.name}
                    </span>
                    <span className="text-[13px] text-ink-muted leading-[18px]">
                      {[
                        t("file.tracks", { count: item.files }),
                        format.length(item.duration),
                        format.fileSize(item.size),
                      ].join(" · ")}
                    </span>
                  </span>
                </PlainButton>
              </li>
            ))}
          </ul>
        )}
      </div>
      {stage.isPending && (
        <p role="status" className="text-ink-muted text-sm">
          {t("add.reading")}
        </p>
      )}
      <UploadError
        kind="audiobook"
        error={error ?? null}
        onOpenBook={onOpenBook}
      />
    </div>
  );
}

/** What the audiobook says about the book, as the add board shows it. */
export function StagedAudiobookCard({
  staged,
  onNotRight,
}: {
  staged: StagedAudiobook;
  onNotRight: (candidate: StagedAudiobook["candidate"]) => void;
}) {
  const { t } = useTranslation(["audiobooks", "books"]);
  const format = useFormat();
  const { candidate } = staged;
  const facts = [
    candidate.publishedYear,
    candidate.language && format.language(candidate.language),
    candidate.series &&
      (candidate.series.position !== null
        ? `${candidate.series.name} #${candidate.series.position}`
        : candidate.series.name),
    t("audiobooks:file.tracks", { count: staged.tracks }),
    format.length(staged.duration),
  ].filter(Boolean);

  return (
    <div className="flex gap-4 rounded-xl border border-border bg-raised p-4">
      <BookCover
        id={staged.id}
        title={candidate.title}
        authors={candidate.authors}
        imageUrl={staged.coverUrl}
        size="small"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-semibold font-serif text-lg leading-6">
          {candidate.title}
        </span>
        <span className="text-sm">{candidate.authors.join(", ")}</span>
        <span className="text-[13px] text-ink-muted leading-[18px]">
          {facts.join(" · ")}
        </span>
        <span className="mt-auto pt-1 text-[13px] text-ink-muted leading-[18px]">
          <button
            type="button"
            onClick={() => onNotRight(candidate)}
            className="cursor-pointer text-accent underline hover:text-accent-hover"
          >
            {t("books:lookup.notRight")}
          </button>
        </span>
      </div>
    </div>
  );
}
