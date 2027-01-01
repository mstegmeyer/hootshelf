import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text } from "react-native";
import type { BookDetail } from "../../data/library.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { showActionMenu } from "../shell/action-menu";
import { useAnnounce } from "../shell/announce.tsx";
import { Chevron } from "../shell/chevron.tsx";
import { useServerReachable } from "../sync/refresh.ts";
import { AudiobookRow } from "./audiobook-section.tsx";
import { CopyRow } from "./copies-section.tsx";
import { EbookRow, type EbookUpload } from "./ebook-section.tsx";
import { useIsLeaving } from "./hold-removal.ts";
import { DeletableRows, Section } from "./section.tsx";

/**
 * The book's copies and files in one list, with "Add" for more of them. The
 * phone cannot add an audiobook, so that is left out of its menu.
 */
export function CopiesAndFiles({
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
  const { t } = useTranslation(["books", "common", "sync"]);
  const reachable = useServerReachable();
  // Dimmed instead of gone, so that the rows below keep their places.
  const isLeaving = useIsLeaving(book);
  useAnnounce(upload.pending && t("ebook.uploading"));
  const audio = book.files.filter((file) => file.format === "audio");
  const ebooks = book.files.filter((file) => file.format !== "audio");

  const openAddMenu = () =>
    showActionMenu({
      title: t("contents.title"),
      message: reachable ? undefined : t("sync:needsServer"),
      cancel: t("common:form.cancel"),
      actions: [
        {
          label: t("copies.add"),
          disabled: !reachable,
          onPress: () =>
            router.push({ pathname: "/add-copy", params: { bookId: book.id } }),
        },
        {
          label: t("ebook.add"),
          disabled: !reachable || upload.pending,
          onPress: upload.choose,
        },
      ],
    });

  return (
    <Section
      title={t("contents.title")}
      aside={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("contents.add")}
          accessibilityState={{ disabled: isLeaving }}
          disabled={isLeaving}
          onPress={openAddMenu}
          style={({ pressed }) => [
            styles.add,
            (pressed || isLeaving) && styles.pressed,
          ]}
        >
          <Text style={styles.addLabel}>{t("contents.add")}</Text>
          <Chevron direction="down" />
        </Pressable>
      }
    >
      {upload.error}
      {book.copies.length + book.files.length > 0 && (
        <DeletableRows>
          {book.copies.map((copy) => (
            <CopyRow
              key={copy.id}
              book={book}
              copy={copy}
              reachable={reachable}
              onLeave={onLeave}
            />
          ))}
          {ebooks.map((file) => (
            <EbookRow
              key={file.id}
              book={book}
              file={file}
              upload={upload}
              showRead={ebooks.length > 1}
              reachable={reachable}
              onLeave={onLeave}
            />
          ))}
          {audio.map((file) => (
            <AudiobookRow
              key={file.id}
              book={book}
              file={file}
              showListen={audio.length > 1}
              reachable={reachable}
              onLeave={onLeave}
            />
          ))}
        </DeletableRows>
      )}
      {upload.pending && (
        <Text style={styles.uploading}>{t("ebook.uploading")}</Text>
      )}
      {!reachable && <NeedsServerHint />}
    </Section>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    add: {
      minHeight: 44,
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      // The turned chevron reaches past its box, and so past the cards' edge.
      paddingRight: 3,
    },
    addLabel: { fontSize: 14, fontWeight: "600", color: colors.accent },
    pressed: { opacity: 0.5 },
    uploading: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  }),
);
