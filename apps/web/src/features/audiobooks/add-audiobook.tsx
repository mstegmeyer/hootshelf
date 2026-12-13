import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Headphones } from "lucide-react";
import { useTranslation } from "react-i18next";
import { FormError } from "../../components/ui/field";
import { ApiError } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { useErrorMessage } from "../../lib/use-error-message";
import { BookCover } from "../books/book-cover";
import { importQuery, type StagedAudiobook, stageAudiobook } from "./queries";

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
          : code === "conflict"
            ? t("audiobooks:upload.incomplete")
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
  const stage = useMutation({
    mutationFn: stageAudiobook,
    onSuccess: onStaged,
  });

  return (
    <div className="flex flex-col gap-4">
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
                key={item.id}
                className="border-border border-t first:border-t-0"
              >
                <button
                  type="button"
                  disabled={stage.isPending}
                  onClick={() => stage.mutate(item.id)}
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
      <AudiobookError error={stage.error} onOpenBook={onOpenBook} />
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
