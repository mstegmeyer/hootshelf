import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { DialogFooter } from "../../components/ui/dialog";
import { FormError } from "../../components/ui/field";
import { SelectField } from "../../components/ui/select";
import { useFormat } from "../../lib/format";
import {
  type Obstacle,
  speechLanguage,
  speechLanguages,
  transcribeObstacle,
} from "./can-transcribe";
import type { TranscriptState } from "./queries";
import type { Ending, TranscriberState } from "./transcriber";
import { useTranscriber } from "./transcriber-provider";

/** Safari puts a page to sleep soon after it was last seen. */
const sleepsWhenHidden = navigator.vendor.startsWith("Apple");

const httpsGuide = "https://github.com/mstegmeyer/hootshelf/wiki/Reverse-Proxy";

export type TranscribedBook = {
  fileId: string;
  title: string;
  language: string | null;
};

/** `undefined` while the browser is still asked. */
function useObstacle() {
  const [obstacle, setObstacle] = useState<Obstacle | null>();
  useEffect(() => {
    const { userAgent, maxTouchPoints, gpu } = navigator as Parameters<
      typeof transcribeObstacle
    >[0] &
      Navigator;
    void transcribeObstacle({
      isSecureContext: window.isSecureContext,
      userAgent,
      maxTouchPoints,
      gpu,
    }).then(setObstacle);
  }, []);
  return obstacle;
}

function Running({
  current,
  onStop,
}: {
  current: NonNullable<TranscriberState["current"]>;
  onStop: () => void;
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
      {!isLoading && total > 0 && (
        <p className="text-ink-muted">
          {[
            t("transcribe.progress", {
              done: format.length(position),
              total: format.length(total),
            }),
            secondsLeft !== null &&
              !current.closing &&
              t("transcribe.left", {
                time: format.length(Math.max(secondsLeft * 1000, 60_000)),
              }),
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
      {current.offline && <p role="status">{t("transcribe.offline")}</p>}
      <p>
        {t(sleepsWhenHidden ? "transcribe.keepVisible" : "transcribe.keepOpen")}
      </p>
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
 * why it cannot be done. Nothing for a complete transcript.
 */
export function TranscribeSection({
  file,
  book,
}: {
  file: TranscriptState;
  book: TranscribedBook;
}) {
  const { t } = useTranslation(["transcripts", "demo"]);
  const format = useFormat();
  const { state, start, stop } = useTranscriber();
  const obstacle = useObstacle();
  const [language, setLanguage] = useState(
    () => speechLanguage(book.language) ?? "",
  );
  const { fileId, title } = book;
  const { current, waiting, ended } = state;

  if (current?.fileId === fileId) {
    return <Running current={current} onStop={() => stop(fileId)} />;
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
  const until = file.transcript?.until;
  if (until === null) return null;

  const reason = (ending: Ending | undefined) => {
    switch (ending) {
      case "movedOn":
      case "noModel":
      case "unreadable":
      case "broken":
        return t(`transcribe.ended.${ending}`);
      case "replaced":
        return t("refused.replaced");
      case "demoFull":
        return t("demo:full");
    }
  };

  const view = () => {
    if (obstacle === undefined) return null;
    if (obstacle) {
      return (
        <p className="text-sm">
          {t(`transcribe.cannot.${obstacle}`)}
          {obstacle === "noHttps" && (
            <>
              {" "}
              <a href={httpsGuide} target="_blank" rel="noreferrer">
                {t("transcribe.cannot.howHttps")}
              </a>
            </>
          )}
        </p>
      );
    }
    if (book.language && !speechLanguage(book.language)) {
      return (
        <p className="text-sm">
          {t("transcribe.cannot.language", {
            language: format.language(book.language),
          })}
        </p>
      );
    }
    const total = file.tracks.reduce((sum, track) => sum + track.duration, 0);
    const languages = speechLanguages
      .map((code) => ({ code, name: format.language(code) ?? code }))
      .sort((a, b) => a.name.localeCompare(b.name));
    return (
      <>
        <SelectField
          label={t("transcribe.language")}
          value={language}
          onChange={(event) => setLanguage(event.target.value)}
        >
          <option value="" disabled>
            {t("transcribe.chooseLanguage")}
          </option>
          {languages.map(({ code, name }) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </SelectField>
        <DialogFooter>
          <Button
            disabled={!language}
            onClick={() => start({ fileId, title, language })}
          >
            {until === undefined
              ? t("transcribe.action")
              : t("transcribe.continue", {
                  done: format.length(until),
                  total: format.length(total),
                })}
          </Button>
        </DialogFooter>
        <p className="text-[13px] text-ink-muted leading-[18px]">
          {t("transcribe.firstTime")}
        </p>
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
      <FormError>{reason(ended[fileId])}</FormError>
      {view()}
    </div>
  );
}
