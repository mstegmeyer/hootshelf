import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import type { BookDetail } from "../../data/library.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useAnnounce } from "../shell/announce.tsx";
import { useServerReachable } from "../sync/refresh.ts";
import { AudiobookRow } from "./audiobook-section.tsx";
import { EbookRow, type EbookUpload } from "./ebook-section.tsx";
import { Rows } from "./section.tsx";

/**
 * The book's audiobook and e-book files in one card, right under its header,
 * as they are what a book is most likely opened for; nothing when it has none.
 * "Add e-book" further down offers the first one.
 */
export function Files({
  book,
  upload,
  onLeave,
}: {
  book: BookDetail;
  upload: EbookUpload;
  /** The book is gone from the library. */
  onLeave: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("books");
  const reachable = useServerReachable();
  useAnnounce(
    upload.pending &&
      book.files.some((file) => file.format !== "audio") &&
      t("ebook.uploading"),
  );
  if (book.files.length === 0) return null;
  const audio = book.files.filter((file) => file.format === "audio");
  const ebooks = book.files.filter((file) => file.format !== "audio");

  return (
    <View style={styles.files}>
      {/* With no e-book, the "Add e-book" button shows these. */}
      {ebooks.length > 0 && upload.error}
      <Rows>
        {audio.map((file, index) => (
          <AudiobookRow
            key={file.id}
            book={book}
            file={file}
            first={index === 0}
            reachable={reachable}
            onLeave={onLeave}
          />
        ))}
        {ebooks.map((file, index) => (
          <EbookRow
            key={file.id}
            book={book}
            file={file}
            upload={upload}
            first={audio.length + index === 0}
            reachable={reachable}
            onLeave={onLeave}
          />
        ))}
      </Rows>
      {ebooks.length > 0 && upload.pending && (
        <Text style={styles.uploading} accessibilityLiveRegion="polite">
          {t("ebook.uploading")}
        </Text>
      )}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    files: { gap: 8 },
    uploading: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  }),
);
