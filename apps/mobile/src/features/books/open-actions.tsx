import { useTranslation } from "react-i18next";
import type { BookDetail } from "../../data/library.ts";
import { positionToOpen } from "../../data/positions.ts";
import { useLocalData } from "../../use-local-data.ts";
import type { OpenButton } from "../downloads/open-buttons.tsx";
import { useIsListening, useOpenAudiobook } from "../player/open-audiobook.ts";
import { useOpenFile } from "../reader/open-file.ts";
import { useReadUnderway } from "./read-underway.ts";

type BookFile = BookDetail["files"][number];

const targetOf = (bookId: string, file: BookFile) => ({
  fileId: file.id,
  bookId,
  format: file.format,
  size: file.size,
});

/**
 * "Read" or "Continue" for an e-book file. `plain` keeps it at "Read": beside
 * a Listen button, two "Continue" would differ only by their icon.
 */
export function useReadButton(
  bookId: string,
  file: BookFile,
  plain = false,
): OpenButton {
  const { t } = useTranslation("reader");
  const underway = useReadUnderway(bookId, file.id);
  const open = useOpenFile();
  return {
    label: underway && !plain ? t("continue") : t("read"),
    accessibilityLabel: t("readLabel", { format: file.format.toUpperCase() }),
    onPress: () => open(targetOf(bookId, file)),
  };
}

/** "Listen", "Continue" or "Pause" for an audiobook; `plain` as for reading. */
export function useListenButton(
  bookId: string,
  file: BookFile,
  plain = false,
): OpenButton {
  const { t } = useTranslation("audiobooks");
  const resume = useLocalData((db) => positionToOpen(db, file.id) !== null);
  const listen = useOpenAudiobook();
  const listening = useIsListening(file.id);
  return {
    label: listening
      ? t("player.pause")
      : resume && !plain
        ? t("continueShort")
        : t("listen"),
    onPress: () => listen(targetOf(bookId, file)),
  };
}
