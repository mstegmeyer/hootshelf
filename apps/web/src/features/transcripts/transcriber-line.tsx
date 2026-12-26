import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFormat } from "../../lib/format";
import type { TranscribedBook } from "./transcribe-section";
import { useTranscriber } from "./transcriber-provider";
import { TranscriptDialog } from "./transcript-dialog";

/** Says at the top of every page what is being transcribed, and opens its dialog. */
export function TranscriberLine() {
  const { t } = useTranslation("transcripts");
  const format = useFormat();
  const { current, waiting } = useTranscriber().state;
  // Kept apart from `current`, so that the dialog stays when its book is done.
  const [opened, setOpened] = useState<TranscribedBook>();
  const line = useRef<HTMLButtonElement>(null);
  return (
    <>
      {current && (
        <button
          ref={line}
          type="button"
          onClick={() => setOpened(current)}
          className="sticky top-[calc(env(safe-area-inset-top)+8px)] z-[5] mb-4 flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl border border-border bg-surface px-4 text-left text-sm shadow-sm hover:bg-sidebar"
        >
          <span className="min-w-0 flex-1 truncate font-medium">
            {t("transcribe.shell", { title: current.title })}
          </span>
          <span className="shrink-0 tabular-nums">
            {format.percent(
              current.total > 0 ? current.position / current.total : 0,
            )}
          </span>
          {waiting.length > 0 && (
            <span className="shrink-0 text-ink-muted">
              {t("transcribe.shellMore", {
                count: waiting.length,
                formatted: format.number(waiting.length),
              })}
            </span>
          )}
        </button>
      )}
      {opened && (
        <TranscriptDialog
          book={opened}
          closeFocus={() => line.current ?? document.getElementById("main")}
          onClose={() => setOpened(undefined)}
        />
      )}
    </>
  );
}
