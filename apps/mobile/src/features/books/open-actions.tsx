import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { ebookToOpen } from "../../data/downloads.ts";
import type { BookDetail } from "../../data/library.ts";
import { positionToOpen } from "../../data/positions.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { cancelDownload } from "../downloads/files.ts";
import {
  type FileDownload,
  type OpenButton,
  useFileDownload,
} from "../downloads/open-buttons.tsx";
import { useIsListening, useOpenAudiobook } from "../player/open-audiobook.ts";
import { useOpenFile } from "../reader/open-file.ts";
import {
  PrimaryButton,
  SecondaryButton,
  TextButton,
} from "../shell/form-controls.tsx";
import type { SymbolName } from "../shell/symbol.tsx";
import { useServerReachable } from "../sync/refresh.ts";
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

/** The files the header opens: the audiobook, and one e-book that opens here. */
export function useOpenableFiles(book: BookDetail) {
  const ebookId = useLocalData((db) => ebookToOpen(db, book.id));
  return {
    audio: book.files.find((file) => file.format === "audio"),
    ebook: book.files.find((file) => file.id === ebookId),
  };
}

/**
 * The header's buttons opening the book, listening first; nothing when no
 * file opens here.
 */
export function OpenActions({ book }: { book: BookDetail }) {
  const styles = useThemed(themedStyles);
  const { audio, ebook } = useOpenableFiles(book);
  if (!audio && !ebook) return null;
  const both = Boolean(audio && ebook);
  return (
    <View style={styles.actions}>
      {audio && <ListenAction bookId={book.id} file={audio} plain={both} />}
      {ebook && (
        <ReadAction
          bookId={book.id}
          file={ebook}
          secondary={!!audio}
          plain={both}
        />
      )}
    </View>
  );
}

function ListenAction({
  bookId,
  file,
  plain,
}: {
  bookId: string;
  file: BookFile;
  plain: boolean;
}) {
  const button = useListenButton(bookId, file, plain);
  const reachable = useServerReachable();
  const listening = useIsListening(file.id);
  const download = useFileDownload(file.id, reachable || listening, true);
  return (
    <HeaderButton
      fileId={file.id}
      symbol="headphones"
      button={button}
      download={download}
    />
  );
}

function ReadAction({
  bookId,
  file,
  secondary,
  plain,
}: {
  bookId: string;
  file: BookFile;
  secondary: boolean;
  plain: boolean;
}) {
  const button = useReadButton(bookId, file, plain);
  const download = useFileDownload(file.id, useServerReachable());
  return (
    <HeaderButton
      fileId={file.id}
      symbol="book"
      button={button}
      download={download}
      secondary={secondary}
    />
  );
}

/** Says how far the file's first download is while it runs. */
function HeaderButton({
  fileId,
  symbol,
  button,
  download,
  secondary = false,
}: {
  fileId: string;
  symbol: SymbolName;
  button: OpenButton;
  download: FileDownload;
  secondary?: boolean;
}) {
  const Button = secondary ? SecondaryButton : PrimaryButton;
  return (
    <View>
      <Button
        symbol={symbol}
        label={button.label}
        accessibilityLabel={button.accessibilityLabel}
        disabled={download.openDisabled}
        onPress={button.onPress}
      />
      <Downloading fileId={fileId} download={download} />
    </View>
  );
}

function Downloading({
  fileId,
  download,
}: {
  fileId: string;
  download: FileDownload;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["downloads", "common"]);
  if (download.progress === null) return null;
  return (
    <View style={styles.downloading}>
      <Text style={styles.progress}>
        {t("progress", { percent: Math.round(download.progress * 100) })}
      </Text>
      <TextButton
        label={t("common:form.cancel")}
        onPress={() => cancelDownload(fileId)}
      />
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    actions: { gap: 8 },
    downloading: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    progress: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  }),
);
