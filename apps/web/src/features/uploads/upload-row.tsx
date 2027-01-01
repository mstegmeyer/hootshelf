import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { useToast } from "../../components/ui/toast";
import { ApiError } from "../../lib/api";
import { audiobookOf } from "../audiobooks/queries";
import { FormatIcon } from "../books/format-icon";
import { bookQuery } from "../books/queries";
import { useUploadReason } from "./upload-error";
import {
  cancelUpload,
  giveUploadTo,
  isRefusedFile,
  retryUpload,
  startUpload,
  type UploadRun,
} from "./upload-runs";

/**
 * A file on its way to a book, as a row of a list: it fills from the left, and
 * a failed one stays with the reason until it is tried again or given up.
 */
export function UploadRow({
  run,
  onGone,
}: {
  run: UploadRun;
  /** The row goes and had the focus: where it belongs then. */
  onGone?: () => void;
}) {
  const { t } = useTranslation([
    "uploads",
    "books",
    "audiobooks",
    "transcripts",
    "common",
  ]);
  const reasonOf = useUploadReason();
  const toast = useToast();
  const row = useRef<HTMLLIElement>(null);
  const gone = useRef(onGone);
  gone.current = onGone;
  useLayoutEffect(() => {
    const element = row.current;
    return () => {
      if (element?.contains(document.activeElement)) gone.current?.();
    };
  }, []);
  // Read before the new buttons are drawn, while the pressed one still is.
  const hadFocus = row.current?.contains(document.activeElement) ?? false;
  useLayoutEffect(() => {
    const element = row.current;
    if (!hadFocus || !element || element.contains(document.activeElement)) {
      return;
    }
    (element.querySelector("button") ?? element).focus();
  });

  const { kind, bookId, bookTitle, error } = run;
  const format = run.name.toLowerCase().endsWith(".pdf") ? "PDF" : "EPUB";
  const asks =
    run.state === "failed" &&
    error instanceof ApiError &&
    error.code === "format_exists";
  const isRefused = run.state === "failed" && isRefusedFile(error);
  const otherBook =
    error instanceof ApiError && error.code === "duplicate_file"
      ? String(error.details.bookId)
      : undefined;
  // The file the question is about, as the book has it now.
  const { data: book } = useQuery({
    ...bookQuery(bookId ?? ""),
    enabled: asks && bookId !== null,
  });
  const existing =
    book &&
    (kind === "audiobook"
      ? audiobookOf(book)
      : book.files.find((file) => file.format === format.toLowerCase()));
  const percent = Math.floor((run.share ?? 0) * 100);
  const progress =
    run.share === null ? t("waiting") : t("progress", { percent });

  const cancel = () => {
    const input = cancelUpload(run.id);
    if (!input) return;
    toast({
      message: t("cancelled"),
      actions: [{ label: t("again"), onClick: () => startUpload(input) }],
    });
  };

  return (
    <li
      ref={row}
      tabIndex={-1}
      className="relative isolate flex flex-wrap items-center first:rounded-t-xl last:rounded-b-xl gap-x-3.5 gap-y-2.5 border-border border-t py-3 pr-2 pl-3.5 first:border-t-0 md:pr-3 md:pl-4"
    >
      {run.state !== "failed" && (
        <div
          role="progressbar"
          aria-label={run.name}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="absolute inset-0 -z-10 overflow-hidden rounded-[inherit]"
        >
          <div
            className="h-full bg-accent-tint transition-[width] duration-(--d-settle) ease-settle"
            style={{ width: `${percent}%` }}
          />
        </div>
      )}
      <FormatIcon
        format={kind}
        size={22}
        strokeWidth={1.75}
        className="text-ink-muted"
      />
      <div className="flex min-w-0 flex-[1_1_130px] flex-col gap-0.5">
        <span className="font-semibold text-[15px] leading-5 [overflow-wrap:anywhere] md:text-sm">
          {run.name}
        </span>
        {run.state !== "failed" && (
          <span className="text-[13px] text-ink-muted tabular-nums leading-[18px]">
            {[
              progress,
              run.file && run.file.count > 1 && t("file", run.file),
              run.continued && t("continuing"),
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        )}
        {run.state === "failed" && error && (
          <span className="font-medium text-[13px] text-danger leading-[18px]">
            {reasonOf(kind, error, { title: bookTitle, format })}{" "}
            {otherBook && (
              <Link
                to="/books/$bookId"
                params={{ bookId: otherBook }}
                className="underline"
              >
                {t("openBook")}
              </Link>
            )}
          </span>
        )}
        {asks && (
          <span className="text-[13px] leading-[18px]">
            {t(`replace.${kind}`, { title: bookTitle, format })}{" "}
            {kind === "ebook"
              ? t("books:upload.replaceText")
              : `${t("audiobooks:add.replaceText")} ${t("transcripts:replaceAudiobook")}`}
          </span>
        )}
      </div>
      <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
        {asks && bookId && bookTitle !== null && (
          <>
            <Button
              variant="secondary"
              size="small"
              blocked={!existing}
              onClick={() =>
                existing &&
                giveUploadTo(run.id, {
                  id: bookId,
                  title: bookTitle,
                  replaces: existing.id,
                })
              }
            >
              {t("audiobooks:section.replace")}
            </Button>
            <Button variant="secondary" size="small" onClick={cancel}>
              {t("replace.keep")}
            </Button>
          </>
        )}
        {!asks && !isRefused && run.state === "failed" && (
          <Button
            variant="secondary"
            size="small"
            onClick={() => retryUpload(run.id)}
          >
            {t("retry")}
          </Button>
        )}
        {!asks && !isRefused && run.state !== "done" && (
          <Button
            variant="secondary"
            size="small"
            blocked={run.attaching}
            onClick={cancel}
          >
            {t("cancel")}
          </Button>
        )}
        {isRefused && (
          <Button
            variant="secondary"
            size="small"
            onClick={() => cancelUpload(run.id)}
          >
            {t("common:toast.close")}
          </Button>
        )}
      </div>
    </li>
  );
}
