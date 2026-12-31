import {
  clock,
  readTranscript,
  type TranscriptRefusal,
  trackOfUnknownLength,
} from "@hootshelf/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Download, RefreshCw, Trash2, Upload } from "lucide-react";
import { type ReactNode, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
} from "../../components/ui/dialog";
import { FormError } from "../../components/ui/field";
import { ApiError } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { useErrorMessage } from "../../lib/use-error-message";
import {
  transcriptQuery,
  useRemoveTranscript,
  useSaveTranscript,
} from "./queries";
import { type TranscribedBook, TranscribeSection } from "./transcribe-section";
import { useTranscriber } from "./transcriber-provider";

const actionRow =
  "flex min-h-11 w-full cursor-pointer items-center gap-3 px-3.5 py-2 text-left font-medium text-ink text-sm no-underline hover:bg-ground hover:text-ink focus-visible:-outline-offset-2 aria-disabled:cursor-default aria-disabled:opacity-60";

function ActionItem({ children }: { children: ReactNode }) {
  return (
    <li className="border-border border-t first:border-t-0">{children}</li>
  );
}

/** Shows, makes, uploads and removes an audiobook's transcript. */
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
  const { t } = useTranslation(["transcripts", "common"]);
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
  const save = useSaveTranscript(fileId);
  const remove = useRemoveTranscript(fileId);
  const input = useRef<HTMLInputElement>(null);
  const uploadButton = useRef<HTMLButtonElement>(null);
  const removeButton = useRef<HTMLButtonElement>(null);
  const cancelRemove = useRef<HTMLButtonElement>(null);
  const removeTextId = useId();
  const [removing, setRemoving] = useState(false);
  const [isAgain, setIsAgain] = useState(false);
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

  const pick = () => {
    if (!read.isPending) input.current?.click();
  };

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
          {state.transcript && <p className="text-sm">{t("replaces")}</p>}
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

    if (isAgain && state.transcript && !isTaken) {
      return (
        <TranscribeSection
          file={state}
          book={book}
          again={{ onClose: () => setIsAgain(false) }}
        />
      );
    }
    const section = <TranscribeSection file={state} book={book} />;
    if (isTaken) return section;

    if (!state.transcript) {
      return (
        <>
          <p className="text-sm">{t("intro")}</p>
          {section}
          <p className="border-border border-t pt-4 text-ink-muted text-sm">
            {t("format")}
          </p>
          <DialogFooter>
            <Button
              ref={uploadButton}
              variant="secondary"
              pending={read.isPending}
              onClick={pick}
            >
              {t("upload")}
            </Button>
          </DialogFooter>
        </>
      );
    }

    const { createdAt, lines, until, model, hasCopies } = state.transcript;
    const added = {
      date: format.date(createdAt),
      count: lines,
      formatted: format.number(lines),
    };
    const about = until === null && (
      <>
        <p className="text-sm">
          {model === null
            ? t("added", added)
            : t("transcribe.made", { ...added, model })}
        </p>
        {!hasCopies && <p className="text-sm">{t("noCopy")}</p>}
      </>
    );

    // Made or uploaded while this was open: there is nothing to manage yet.
    const isTranscribed =
      wasTaken && transcriber.ended[fileId] === "finished" && until === null;
    if (isTranscribed || save.isSuccess) {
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
            <Button onClick={onClose}>{t("done")}</Button>
          </DialogFooter>
        </>
      );
    }

    return (
      <>
        {section}
        {about}
        <ul className="shrink-0 overflow-hidden rounded-xl border border-border">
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
          {until === null && (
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
            <button
              type="button"
              className={actionRow}
              aria-disabled={read.isPending}
              onClick={pick}
            >
              <Upload aria-hidden size={18} />
              {t("uploadAnother")}
            </button>
          </ActionItem>
          <ActionItem>
            <button
              ref={removeButton}
              type="button"
              className={cn(actionRow, "text-danger hover:text-danger")}
              onClick={() => {
                remove.reset();
                setRemoving(true);
              }}
            >
              <Trash2 aria-hidden size={18} />
              {t("remove")}
            </button>
          </ActionItem>
        </ul>
      </>
    );
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent title={t("title")} layout="sheet" closeFocus={closeFocus}>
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
        {/* Outside the views: removing changes the view while this is open. */}
        <Dialog open={removing} onOpenChange={setRemoving}>
          <DialogContent
            title={t("removeTitle")}
            describedBy={removeTextId}
            initialFocus={cancelRemove}
            // The button that asked, or after a removal the one that is left.
            closeFocus={() => removeButton.current ?? uploadButton.current}
          >
            <p id={removeTextId} className="text-sm">
              {t("removeText")}
            </p>
            <FormError>
              {remove.error ? errorMessage(remove.error) : undefined}
            </FormError>
            <DialogFooter>
              <Button
                variant="dangerSolid"
                pending={remove.isPending}
                onClick={() =>
                  remove.mutate(undefined, {
                    onSuccess: () => setRemoving(false),
                  })
                }
              >
                {t("remove")}
              </Button>
              <DialogClose asChild>
                <Button ref={cancelRemove} variant="secondary">
                  {t("common:form.cancel")}
                </Button>
              </DialogClose>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </DialogContent>
    </Dialog>
  );
}
