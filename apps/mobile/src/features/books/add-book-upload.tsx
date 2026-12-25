import { useMutation } from "@tanstack/react-query";
import { File } from "expo-file-system";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { themed, useThemed } from "../../use-colors.ts";
import {
  ApiError,
  callServer,
  errorCode,
  sendUpload,
  useErrorMessage,
} from "../server/call.ts";
import { useAnnounce } from "../shell/announce.tsx";
import { SecondaryButton, TextButton } from "../shell/form-controls.tsx";
import { RefusalText } from "../shell/sheet.tsx";
import type { Candidate, Staged } from "./add-book-flow.ts";
import { CandidateCard, type CardCover } from "./candidate.tsx";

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

/**
 * "Upload e-book", as the web's: reads an EPUB and shows what it says about
 * the book; for a PDF, or an EPUB without a title, the other tabs identify
 * the book.
 */
export function EbookUpload({
  staged,
  onStaged,
  onNotRight,
  onOpenBook,
  cover,
  children,
}: {
  staged: Staged | undefined;
  onStaged: (staged: Staged) => void;
  onNotRight: (candidate: Candidate) => void;
  onOpenBook: (bookId: string) => void;
  /** The card's cover as chosen, for a file without one of its own. */
  cover: (candidate: Candidate) => CardCover;
  /** The add buttons for the book the file describes. */
  children: (candidate: Candidate) => ReactNode;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("books");
  const upload = useMutation({
    mutationFn: async (file: File): Promise<Staged> => {
      let id: string;
      try {
        id = await sendUpload(file);
      } finally {
        discard(file);
      }
      try {
        const { contents } = await callServer((api) =>
          api.uploads[":id"].$get({ param: { id } }),
        );
        if (contents?.kind !== "ebook") {
          throw new ApiError(409, "upload_incomplete", "No e-book", {});
        }
        return { ...contents, id };
      } catch (error) {
        // A file the server refused, such as one the library has.
        if (error instanceof ApiError) void discardUpload(id);
        throw error;
      }
    },
    onSuccess: onStaged,
  });
  useAnnounce(upload.isPending && t("upload.reading"));
  const choose = async () => {
    const file = await pickEbook();
    if (file) upload.mutate(file);
  };

  return (
    <View style={styles.tab}>
      <View style={styles.choose}>
        <Text style={styles.label}>{t("upload.choose")}</Text>
        <SecondaryButton
          label={t("upload.chooseFile")}
          disabled={upload.isPending}
          onPress={choose}
        />
        <Text style={styles.hint}>{t("upload.hint")}</Text>
      </View>
      {upload.isPending && (
        <Text style={styles.muted}>{t("upload.reading")}</Text>
      )}
      <UploadError error={upload.error} onOpenBook={onOpenBook} />
      {staged && !upload.isPending && (
        <>
          {staged.isProtected && (
            <View style={styles.notice}>
              <Text style={styles.noticeText}>{t("upload.protected")}</Text>
            </View>
          )}
          {staged.candidate ? (
            <>
              <CandidateCard
                candidate={staged.candidate}
                fileCoverUrl={staged.coverUrl}
                {...cover(staged.candidate)}
                onNotRight={() =>
                  staged.candidate && onNotRight(staged.candidate)
                }
              />
              {children(staged.candidate)}
            </>
          ) : (
            <Text style={styles.text}>{t("upload.identify")}</Text>
          )}
        </>
      )}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    tab: { gap: 20 },
    choose: { gap: 6 },
    label: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: "600",
      color: colors.ink,
    },
    hint: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
    error: { gap: 4, alignItems: "flex-start" },
    text: { fontSize: 14, lineHeight: 20, color: colors.ink },
    muted: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    notice: {
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderRadius: 12,
      backgroundColor: colors.sidebar,
    },
    noticeText: { fontSize: 14, lineHeight: 20, color: colors.inkNav },
  }),
);
