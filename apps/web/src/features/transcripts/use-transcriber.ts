import { createContext, useContext } from "react";
import { useTranslation } from "react-i18next";
import { isPhoneOrTablet } from "./can-transcribe";
import type { Book, Ending, TranscriberState } from "./transcriber";

/** Safari puts a hidden page to sleep and gives it no graphics chip. */
export const sleepsWhenHidden = navigator.vendor.startsWith("Apple");

export const isPhone = isPhoneOrTablet(navigator);

export const TranscriberContext = createContext<{
  state: TranscriberState;
  /** Over once the removal of the transcript from before was answered. */
  start(book: Book): Promise<void>;
  stop(fileId: string): void;
} | null>(null);

export function useTranscriber() {
  const transcriber = useContext(TranscriberContext);
  if (!transcriber) {
    throw new Error("useTranscriber needs a TranscriberProvider");
  }
  return transcriber;
}

/** Why transcribing ended before its time, as far as there is something to say. */
export function useEndingReason() {
  const { t } = useTranslation(["transcripts", "demo"]);
  return (ending: Ending | undefined) => {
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
}
