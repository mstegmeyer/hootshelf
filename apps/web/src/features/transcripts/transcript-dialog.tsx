import {
  clock,
  readTranscript,
  type TranscriptRefusal,
  trackOfUnknownLength,
} from "@hootshelf/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Download, Ellipsis, RefreshCw, Trash2, Upload } from "lucide-react";
import { type ReactNode, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import {
  Button,
  PlainButton,
  ringOverRowIcon,
} from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
} from "../../components/ui/dialog";
import { FormError } from "../../components/ui/field";
import { HeldRow } from "../../components/ui/held-row";
import { ApiError } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { useErrorMessage } from "../../lib/use-error-message";
import {
  heldTranscript,
  transcriptQuery,
  useHoldRemoval,
  useSaveTranscript,
  useTranscript,
} from "./queries";
import { type TranscribedBook, TranscribeSection } from "./transcribe-section";
import { useKeepFocus } from "./use-keep-focus";
import { useTranscriber } from "./use-transcriber";

const actionRow =
  "flex min-h-11 w-full cursor-pointer items-center gap-3 px-3.5 py-2 text-left font-medium text-ink text-sm no-underline hover:bg-raised hover:text-ink focus-visible:-outline-offset-2";

function ActionItem({ children }: { children: ReactNode }) {
  return (
    <li className="border-border border-t first:border-t-0">{children}</li>
  );
}

/** Makes, uploads and removes an audiobook's transcript. */
export function TranscriptBody({
  book,
  onDone,
  actionsOpen = false,
}: {
  book: TranscribedBook;
  /** Once a transcript has been made or saved, and that has been read. */
  onDone: () => void;
  /** Whether what can be done with a stored transcript shows at once. */
  actionsOpen?: boolean;
}) {
  const { t } = useTranslation(["transcripts", "reader", "common"]);
  const format = useFormat();
  const errorMessage = useErrorMessage();
  const { fileId } = book;
  const { state: transcriber } = useTranscriber();
  // Being transcribed or next in line: no other transcript is taken then.
  const isTaken =
    transcriber.current?.fileId === fileId ||
    transcriber.waiting.some((waiting) => waiting.fileId === fileId);
  const [wasTaken, setWasTaken] = useState(isTaken);
  if (isTaken && !wasTaken) setWasTaken(true);
  const { data: state, error, refetch } = useQuery(transcriptQuery(fileId));
  const transcript = useTranscript(fileId);
  const save = useSaveTranscript(fileId);
  const holdRemoval = useHoldRemoval();
  const input = useRef<HTMLInputElement>(null);
  const [isAgain, setIsAgain] = useState(false);
  const [isMore, setIsMore] = useState(actionsOpen);
  const more = useId();
  const read = useMutation({
    // Reading local files needs no connection.
    networkMode: "always",
    mutationFn: async ({
      chosen,
      against,
    }: {
      chosen: File[];
      against: NonNullable<typeof state>;
    }) => {
      const files = await Promise.all(
        chosen.map(async (file) => ({
          name: file.name,
          text: await file.text(),
        })),
      );
      return {
        createdAt: against.createdAt,
        tracks: against.tracks.length,
        files,
        result: readTranscript(files, against.tracks),
      };
    },
  });

  const pick = () => input.current?.click();

  const refusal = (refused: TranscriptRefusal, tracks: number) => {
    switch (refused.reason) {
      case "unknownLength":
        return t("refused.unknownLength", { track: refused.track });
      case "wrongNumber":
        return t("refused.wrongNumber", {
          count: tracks,
          formatted: format.number(tracks),
          files: format.number(refused.files),
        });
      case "notWebVtt":
        return t("refused.notWebVtt", { file: refused.file });
      case "noLines":
        return t("refused.noLines", { file: refused.file });
      case "afterEnd":
        return t("refused.afterEnd", {
          file: refused.file,
          start: clock(refused.start),
          end: clock(refused.end),
        });
    }
  };

  const saveError = (failed: Error) => {
    const code = failed instanceof ApiError ? failed.code : undefined;
    if (code === "audiobook_replaced") return t("refused.replaced");
    if (code === "file_too_large") return t("refused.tooLarge");
    return errorMessage(failed);
  };

  const chooseOthers = (variant: "primary" | "secondary") => (
    <Button variant={variant} blocked={save.isPending} onClick={pick}>
      {t("chooseOthers")}
    </Button>
  );

  const view = () => {
    if (!state) {
      return error && <QueryError error={error} onRetry={() => refetch()} />;
    }

    const unknown = trackOfUnknownLength(state.tracks);
    if (unknown !== null) {
      return (
        <p className="text-sm [overflow-wrap:anywhere]">
          {t("refused.unknownLength", { track: unknown })}
        </p>
      );
    }

    if (read.error) {
      return (
        <>
          <FormError>{t("common:errors.generic")}</FormError>
          <DialogFooter>{chooseOthers("primary")}</DialogFooter>
        </>
      );
    }

    if (read.data) {
      const { createdAt, tracks, files, result } = read.data;
      if ("refused" in result) {
        return (
          <>
            <div className="[overflow-wrap:anywhere]">
              <FormError>{refusal(result.refused, tracks)}</FormError>
            </div>
            <DialogFooter>{chooseOthers("primary")}</DialogFooter>
          </>
        );
      }
      // The server refuses these files for good: they were checked against the
      // audio that was replaced.
      const replaced =
        save.error instanceof ApiError &&
        save.error.code === "audiobook_replaced";
      return (
        <>
          <h3 className="font-semibold text-base">{t("chosen")}</h3>
          <ul className="max-h-60 shrink-0 overflow-y-auto rounded-xl border border-border">
            {result.parts.map((part) => (
              <li
                key={part.file}
                className="flex flex-col gap-0.5 border-border border-t px-3.5 py-2.5 [overflow-wrap:anywhere] first:border-t-0"
              >
                <span className="font-semibold text-sm">{part.file}</span>
                <span className="text-[13px] text-ink-muted leading-[18px]">
                  {[
                    part.track ?? t("wholeBook"),
                    part.lines
                      ? t("lines", {
                          count: part.lines,
                          formatted: format.number(part.lines),
                        })
                      : t("noLines"),
                  ].join(" · ")}
                </span>
              </li>
            ))}
          </ul>
          {transcript && <p className="text-sm">{t("replaces")}</p>}
          <FormError>
            {save.error ? saveError(save.error) : undefined}
          </FormError>
          <DialogFooter>
            {!replaced && (
              <Button
                pending={save.isPending}
                onClick={() =>
                  save.mutate({ createdAt, files }, { onSuccess: read.reset })
                }
              >
                {t("save")}
              </Button>
            )}
            {chooseOthers(replaced ? "primary" : "secondary")}
          </DialogFooter>
        </>
      );
    }

    if (isAgain && transcript && !isTaken) {
      return (
        <TranscribeSection
          file={state}
          book={book}
          again={{ onClose: () => setIsAgain(false) }}
        />
      );
    }
    const upload = !transcript && (
      <div className="flex flex-col items-start gap-2 border-border border-t pt-3 text-sm">
        <p>{t("haveOne")}</p>
        <Button variant="secondary" pending={read.isPending} onClick={pick}>
          {t("uploadIt")}
        </Button>
        <p className="text-[13px] text-ink-muted leading-[18px]">
          {t("format")}
        </p>
      </div>
    );
    const section = (
      <TranscribeSection
        file={{ ...state, transcript: transcript ?? null }}
        book={book}
        upload={upload}
      />
    );
    if (isTaken) return section;

    const stored = state.transcript;
    const added = stored && {
      date: format.date(stored.createdAt),
      count: stored.lines,
      formatted: format.number(stored.lines),
    };
    const about = stored?.until === null && (
      <>
        <p className="text-sm">
          {stored.model === null
            ? t("added", { ...added })
            : t("transcribe.made", { ...added, model: stored.model })}
        </p>
        {!stored.hasCopies && <p className="text-sm">{t("noCopy")}</p>}
      </>
    );

    // Made or uploaded while this was open: there is nothing to manage yet.
    const isTranscribed =
      wasTaken &&
      transcriber.ended[fileId] === "finished" &&
      stored?.until === null;
    if (isTranscribed || (stored && save.isSuccess)) {
      return (
        <>
          <div className="flex flex-col gap-3">
            <p className="font-semibold text-sm [overflow-wrap:anywhere]">
              {isTranscribed
                ? t("transcribe.done", { title: book.title })
                : t("saved")}
            </p>
            {about}
          </div>
          <DialogFooter>
            <Button onClick={onDone}>{t("done")}</Button>
          </DialogFooter>
        </>
      );
    }

    return (
      <>
        {stored && (
          <HeldRow
            as="div"
            held={heldTranscript(fileId)}
            label={t("removed")}
            className="flex shrink-0 flex-col gap-5"
          >
            {section}
            {about}
            <Button
              variant="ghost"
              aria-expanded={isMore}
              aria-controls={isMore ? more : undefined}
              onClick={() => setIsMore(!isMore)}
              className="gap-1.5 self-start"
            >
              <Ellipsis aria-hidden size={18} />
              {t("reader:more")}
            </Button>
            <ul
              id={more}
              hidden={!isMore}
              className="shrink-0 overflow-hidden rounded-xl border border-border"
            >
              {stored.until === null && (
                <ActionItem>
                  <button
                    type="button"
                    className={actionRow}
                    onClick={() => setIsAgain(true)}
                  >
                    <RefreshCw aria-hidden size={18} />
                    {t("transcribe.again")}
                  </button>
                </ActionItem>
              )}
              <ActionItem>
                <PlainButton
                  className={cn(actionRow, ringOverRowIcon)}
                  pending={read.isPending}
                  onClick={pick}
                >
                  <Upload aria-hidden size={18} />
                  {t("uploadAnother")}
                </PlainButton>
              </ActionItem>
              <ActionItem>
                <a
                  href={`/api/v1/files/${fileId}/transcript.vtt`}
                  download
                  className={actionRow}
                >
                  <Download aria-hidden size={18} />
                  {t("download")}
                </a>
              </ActionItem>
              <ActionItem>
                <button
                  type="button"
                  className={cn(actionRow, "text-danger hover:text-danger")}
                  onClick={() => holdRemoval(book, stored.createdAt)}
                >
                  <Trash2 aria-hidden size={18} />
                  {t("remove")}
                </button>
              </ActionItem>
            </ul>
          </HeldRow>
        )}
        {!transcript && section}
      </>
    );
  };

  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        accept=".vtt,text/vtt"
        aria-label={t("upload")}
        hidden
        onChange={(event) => {
          const chosen = [...(event.target.files ?? [])];
          event.target.value = "";
          if (!state || chosen.length === 0) return;
          save.reset();
          read.mutate({ chosen, against: state });
        }}
      />
      {view()}
    </>
  );
}

/** Makes and manages an audiobook's transcript from the book's page. */
export function TranscriptDialog({
  book,
  closeFocus,
  onClose,
}: {
  book: TranscribedBook;
  /** What opened the dialog is a menu's item, which is gone by then. */
  closeFocus: () => HTMLElement | null;
  onClose: () => void;
}) {
  const { t } = useTranslation("transcripts");
  const keepFocus = useKeepFocus();
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent title={t("title")} layout="sheet" closeFocus={closeFocus}>
        <div ref={keepFocus} className="contents">
          <TranscriptBody book={book} onDone={onClose} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
