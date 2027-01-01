import { File } from "expo-file-system";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { themed, useThemed } from "../../use-colors.ts";
import {
  ApiError,
  callServer,
  errorCode,
  useErrorMessage,
} from "../server/call.ts";
import { TextButton } from "../shell/form-controls.tsx";
import { RefusalText } from "../shell/sheet.tsx";

/** Asks the system's document picker for an EPUB or PDF; null when cancelled. */
export async function pickEbook() {
  const picked = await File.pickFileAsync({
    mimeTypes: ["application/epub+zip", "application/pdf"],
  });
  return picked.canceled ? null : picked.result;
}

export const formatOf = (file: File) =>
  file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf"
    ? "pdf"
    : "epub";

/**
 * Deletes the picker's copy of a file once the server has it or the upload
 * is given up: e-books can be large.
 */
export function discard(file: File) {
  if (file.exists) file.delete();
}

/** Deletes an upload the server did not take; it would go by itself a day later. */
export const discardUpload = (id: string) =>
  callServer((api) => api.uploads[":id"].$delete({ param: { id } })).catch(
    () => undefined,
  );

/** Why an e-book file was not taken, with a way to the book that has it. */
export function UploadError({
  error,
  onOpenBook,
}: {
  error: Error | null;
  onOpenBook: (bookId: string) => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("uploads");
  const errorMessage = useErrorMessage();
  if (!error) return null;
  const code = errorCode(error);
  if (code === "duplicate_file" && error instanceof ApiError) {
    return (
      <View style={styles.error}>
        <RefusalText message={t("ebook.duplicate")} />
        <TextButton
          label={t("openBook")}
          onPress={() => onOpenBook(String(error.details.bookId))}
        />
      </View>
    );
  }
  return (
    <RefusalText
      message={
        code === "unsupported_file"
          ? t("ebook.unsupported")
          : code === "unreadable_file"
            ? t("ebook.unreadable")
            : code === "file_too_large"
              ? t("ebook.tooLarge")
              : errorMessage(error)
      }
    />
  );
}

const themedStyles = themed(() =>
  StyleSheet.create({
    error: { gap: 4, alignItems: "flex-start" },
  }),
);
