import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Headphones } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { FormError } from "../../components/ui/field";
import { ApiError } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { useErrorMessage } from "../../lib/use-error-message";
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
  cancelRememberedUpload,
  type Progress,
  UploadStopped,
  uploadAudiobook,
} from "../uploads/upload";
import { UploadProgress } from "./upload-progress";

/** The audiobook an upload holds; audio files never make an e-book. */
function audiobook(staged: Staged): StagedAudiobook {
  if (staged.kind !== "audiobook") {
    throw new ApiError(400, "unsupported_file", "Not an audiobook");
  }
  return staged;
}

/** Why an audiobook was not taken, with a link to the book that has it. */
export function AudiobookError({
  error,
  onOpenBook,
}: {
  error: Error | null;
  onOpenBook?: () => void;
}) {
  const { t } = useTranslation(["audiobooks", "books"]);
  const errorMessage = useErrorMessage();
  if (!error) return null;
  if (error instanceof UploadStopped) {
    return <FormError>{t("audiobooks:upload.stopped")}</FormError>;
  }
  const code = error instanceof ApiError ? error.code : undefined;
  if (code === "duplicate_file" && error instanceof ApiError) {
    return (
      <FormError>
        {t("audiobooks:upload.duplicate")}{" "}
        <Link
          to="/books/$bookId"
          params={{ bookId: String(error.details.bookId) }}
          onClick={onOpenBook}
        >
          {t("books:upload.openBook")}
        </Link>
      </FormError>
    );
  }
  return (
    <FormError>
      {code === "unsupported_file"
        ? t("audiobooks:upload.unsupported")
        : code === "file_too_large"
          ? t("audiobooks:upload.tooLarge")
          : code === "upload_incomplete"
            ? t("audiobooks:upload.incomplete")
            : code === "beyond_end"
              ? t("audiobooks:upload.beyondEnd")
              : errorMessage(error)}
    </FormError>
  );
}

/** The ways to bring an audiobook in; each ends in a staged audiobook. */
export function AddAudiobook({
  onStaged,
  onOpenBook,
}: {
  onStaged: (staged: StagedAudiobook) => void;
  onOpenBook?: () => void;
}) {
  const { t } = useTranslation("audiobooks");
  const format = useFormat();
  const { data: items } = useQuery(importQuery);
  const filesInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController>(null);
  const printRef = useRef<string | undefined>(undefined);
  const [progress, setProgress] = useState<Progress>();
  const [continued, setContinued] = useState(false);
  const stage = useMutation({
    mutationFn: async (name: string) => audiobook(await stageImport(name)),
    onSuccess: onStaged,
  });
  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      setContinued(false);
      const controller = new AbortController();
      abort.current = controller;
      printRef.current = audiobookFingerprint(files);
      try {
        const id = await uploadAudiobook(files, {
          signal: controller.signal,
          onProgress: (found) => {
            setProgress(found);
            setContinued(found.resumed);
          },
        });
        return audiobook(await readUpload(id));
      } finally {
        abort.current = null;
        setProgress(undefined);
      }
    },
    onSuccess: onStaged,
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

  const choose = (input: HTMLInputElement) => {
    const files = [...(input.files ?? [])];
    input.value = "";
    if (files.length > 0) upload.mutate(files);
  };
  const busy = stage.isPending || upload.isPending;
  const error = [upload.error, stage.error].find(
    (found) => found && found.name !== "AbortError",
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => filesInput.current?.click()}
          >
            {t("add.chooseFiles")}
          </Button>
          <Button
            variant="secondary"
            disabled={busy}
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
      </div>
      {continued && (
        <p role="status" className="text-ink-muted text-sm">
          {t("upload.continuing")}
        </p>
      )}
      {progress && (
        <UploadProgress
          file={progress.file}
          count={progress.count}
          sent={progress.sent}
          total={progress.total}
          onCancel={cancel}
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
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => stage.mutate(item.name)}
                  className="flex w-full cursor-pointer items-center gap-3 px-3.5 py-3 text-left hover:bg-sidebar disabled:opacity-60"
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
                </button>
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
      <AudiobookError error={error ?? null} onOpenBook={onOpenBook} />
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
    t("audiobooks:file.tracks", { count: staged.tracks }),
    format.length(staged.duration),
  ].filter(Boolean);

  return (
    <div className="flex gap-4 rounded-xl border border-border bg-ground p-4">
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
