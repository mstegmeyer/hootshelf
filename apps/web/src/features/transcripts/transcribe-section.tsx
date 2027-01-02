import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { DialogFooter } from "../../components/ui/dialog";
import { FormError } from "../../components/ui/field";
import { useFormat } from "../../lib/format";
import { type Obstacle, speechLanguage, usableModels } from "./can-transcribe";
import { type TranscriptState, transcriptLinesQuery } from "./queries";
import { type SpeechModel, speechModel } from "./speech-models";
import { StartForm } from "./start-form";
import type { TranscriberState } from "./transcriber";
import {
  isPhone,
  sleepsWhenHidden,
  useEndingReason,
  useTranscriber,
} from "./use-transcriber";

const httpsGuide = "https://github.com/mstegmeyer/hootshelf/wiki/Reverse-Proxy";

export type TranscribedBook = {
  fileId: string;
  title: string;
  language: string | null;
};

/**
 * The last answer, so that what is drawn anew has its button at once and it can
 * take the focus.
 */
let known: SpeechModel[] | Obstacle | undefined;

/** The models that run here or why none does, `undefined` while the browser is still asked. */
function useUsableModels() {
  const [usable, setUsable] = useState(known);
  useEffect(() => {
    const { userAgent, maxTouchPoints, gpu } = navigator as Parameters<
      typeof usableModels
    >[0] &
      Navigator;
    void usableModels({
      isSecureContext: window.isSecureContext,
      userAgent,
      maxTouchPoints,
      gpu,
    }).then((answer) => {
      known = answer;
      setUsable(answer);
    });
  }, []);
  return usable;
}

const keepRunning = isPhone
  ? "transcribe.keepInFront"
  : sleepsWhenHidden
    ? "transcribe.keepVisible"
    : "transcribe.keepOpen";

/** The last lines of what is written, as they come. */
function LatestLines({
  fileId,
  createdAt,
  until,
}: {
  fileId: string;
  createdAt: number;
  /** How far the transcript is, `null` once it is complete. */
  until: number | null;
}) {
  const { data, refetch } = useQuery(transcriptLinesQuery(fileId, createdAt));
  // biome-ignore lint/correctness/useExhaustiveDependencies: a transcript that grows has more lines
  useEffect(() => {
    void refetch();
  }, [until, refetch]);
  const latest = data?.lines.slice(-3) ?? [];
  if (latest.length === 0) return null;
  return (
    <ul className="rounded-xl bg-raised px-3 py-2 text-ink-muted [overflow-wrap:anywhere]">
      {latest.map(({ start, text }) => (
        <li key={start}>{text}</li>
      ))}
    </ul>
  );
}

function Running({
  current,
  onStop,
  children,
}: {
  current: NonNullable<TranscriberState["current"]>;
  onStop: () => void;
  children?: ReactNode;
}) {
  const { t } = useTranslation("transcripts");
  const format = useFormat();
  const { loaded, toLoad, position, total, secondsLeft } = current;
  const isLoading = current.phase === "model" && loaded < toLoad;
  const [done, of] = isLoading ? [loaded, toLoad] : [position, total];
  const label = isLoading
    ? t("transcribe.loadingModel", {
        loaded: format.fileSize(loaded),
        total: format.fileSize(toLoad),
      })
    : t("transcribe.running");
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p className="font-semibold">{label}</p>
      <progress
        aria-label={label}
        value={of > 0 ? done : undefined}
        max={of > 0 ? of : undefined}
        className="h-2 w-full shrink-0 appearance-none overflow-hidden rounded-full border-0 bg-chip [&::-moz-progress-bar]:bg-accent indeterminate:[&::-moz-progress-bar]:bg-transparent [&::-webkit-progress-bar]:bg-chip [&::-webkit-progress-value]:bg-accent"
      />
      {children}
      {!isLoading && total > 0 && (
        <p className="text-ink-muted">
          {[
            format.percent(position / total),
            secondsLeft !== null &&
              !current.closing &&
              t("transcribe.left", {
                time: format.length(Math.max(secondsLeft * 1000, 60_000)),
              }),
          ]
            .filter(Boolean)
            .join(", ")}
        </p>
      )}
      {current.offline && <p role="status">{t("transcribe.offline")}</p>}
      <p>{t(keepRunning)}</p>
      {/* Once closing there is nothing left to stop, only lines to send. */}
      {!current.closing && (
        <DialogFooter>
          <Button variant="secondary" onClick={onStop}>
            {t("transcribe.stop")}
          </Button>
        </DialogFooter>
      )}
    </div>
  );
}

/**
 * Transcribing the audiobook in this browser: starting it, how far it is, or
 * why it cannot be done. For a complete transcript only what `again` asks for.
 */
export function TranscribeSection({
  file,
  book,
  again,
  upload,
  lines = true,
  compact = false,
}: {
  file: TranscriptState;
  book: TranscribedBook;
  /** The transcript is to be made anew; `onClose` once that starts or is given up. */
  again?: { onClose: () => void };
  /** For a transcript that somebody has already. */
  upload?: ReactNode;
  /** Whether the lines show here while they are written. */
  lines?: boolean;
  /**
   * Above an unfinished transcript's lines, which need the room: how far it is
   * and the button to go on or to stop.
   */
  compact?: boolean;
}) {
  const { t } = useTranslation(["transcripts", "demo", "common"]);
  const format = useFormat();
  const { state, start, stop } = useTranscriber();
  const usable = useUsableModels();
  const endingReason = useEndingReason();
  const { fileId, title } = book;
  const { current, waiting, ended } = state;
  const [isStarting, setIsStarting] = useState(false);

  if (compact) {
    const until = file.transcript?.until;
    const model =
      Array.isArray(usable) &&
      usable.find(({ name }) => name === file.transcript?.model);
    const language = model && speechLanguage(book.language, [model]);
    const isHere = current?.fileId === fileId;
    const isWaiting = waiting.some((other) => other.fileId === fileId);
    return (
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 text-sm">
        {until != null && (
          <p>{t("transcribe.upToShort", { time: format.length(until) })}</p>
        )}
        {isHere || isWaiting
          ? !(isHere && current.closing) && (
              <Button variant="secondary" onClick={() => stop(fileId)}>
                {t(isHere ? "transcribe.stop" : "transcribe.leaveLine")}
              </Button>
            )
          : // What has to be chosen first is under "More".
            model &&
            language && (
              <Button
                pending={isStarting}
                onClick={async () => {
                  setIsStarting(true);
                  await start({ fileId, title, language, model: model.name });
                  setIsStarting(false);
                }}
              >
                {t("transcribe.goOn")}
              </Button>
            )}
      </div>
    );
  }

  if (current?.fileId === fileId) {
    return (
      <Running current={current} onStop={() => stop(fileId)}>
        {lines && file.transcript && (
          <LatestLines
            fileId={fileId}
            createdAt={file.transcript.createdAt}
            until={file.transcript.until}
          />
        )}
      </Running>
    );
  }
  const place = waiting.findIndex((other) => other.fileId === fileId);
  if (current && place >= 0) {
    const before = waiting[place - 1] ?? current;
    return (
      <div className="flex flex-col gap-3 text-sm [overflow-wrap:anywhere]">
        <p>{t("transcribe.waiting", { title: before.title })}</p>
        <DialogFooter>
          <Button variant="secondary" onClick={() => stop(fileId)}>
            {t("transcribe.leaveLine")}
          </Button>
        </DialogFooter>
      </div>
    );
  }

  const error = <FormError>{endingReason(ended[fileId])}</FormError>;

  const { transcript } = file;
  const isComplete = transcript?.until === null;
  if (isComplete && !again) return error;
  const until = transcript?.until ?? undefined;

  const cancel = again && (
    <Button variant="secondary" onClick={again.onClose}>
      {t("common:form.cancel")}
    </Button>
  );

  const view = () => {
    if (usable === undefined) return null;
    if (typeof usable === "string") {
      return (
        <>
          <p className="text-sm">
            {t(`transcribe.cannot.${usable}`)}
            {usable === "noHttps" && (
              <>
                {" "}
                <a href={httpsGuide} target="_blank" rel="noreferrer">
                  {t("transcribe.cannot.howHttps")}
                </a>
              </>
            )}
          </p>
          {upload}
          {cancel && <DialogFooter>{cancel}</DialogFooter>}
        </>
      );
    }

    const begin =
      (replaces?: number) =>
      async (chosen: { language: string; model: string }) => {
        await start({ fileId, title, ...chosen, replaces });
        again?.onClose();
      };
    if (transcript && until !== undefined) {
      const model = usable.find(({ name }) => name === transcript.model);
      if (model) {
        const total = file.tracks.reduce(
          (sum, { duration }) => sum + duration,
          0,
        );
        return (
          <StartForm
            key="continue"
            models={[model]}
            bookLanguage={book.language}
            action={t("transcribe.continue", {
              done: format.length(until),
              total: format.length(total),
            })}
            onStart={begin()}
          />
        );
      }
      const isOffered = speechModel(transcript.model) !== undefined;
      return (
        <>
          <p className="text-sm">
            {t(isOffered ? "transcribe.otherDevice" : "transcribe.modelGone", {
              model: transcript.model,
            })}
          </p>
          <StartForm
            key="startOver"
            models={usable}
            bookLanguage={book.language}
            action={t("transcribe.startOver")}
            onStart={begin(transcript.createdAt)}
          />
        </>
      );
    }
    return (
      <>
        {transcript && <p className="text-sm">{t("replaces")}</p>}
        <StartForm
          key="start"
          models={usable}
          bookLanguage={book.language}
          action={t("transcribe.action")}
          onStart={begin(transcript?.createdAt)}
          upload={upload}
        >
          {cancel}
        </StartForm>
      </>
    );
  };

  return (
    <div className="flex flex-col gap-3">
      {until !== undefined && (
        <p className="text-sm">
          {t("transcribe.upTo", { time: format.length(until) })}
        </p>
      )}
      {error}
      {view()}
    </div>
  );
}
