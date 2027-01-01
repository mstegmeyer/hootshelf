import { type AddOption, addOptions } from "@hootshelf/core";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, StyleSheet, Text } from "react-native";
import type { BookDetail } from "../../data/library.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { showActionMenu } from "../shell/action-menu";
import { useAnnounce } from "../shell/announce.tsx";
import { Chevron } from "../shell/chevron.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { usePickSheet } from "../shell/use-pick-sheet.ts";
import { useServerReachable } from "../sync/refresh.ts";
import { AudiobookRow } from "./audiobook-section.tsx";
import { CopyRow } from "./copies-section.tsx";
import { EbookRow, type EbookUpload } from "./ebook-section.tsx";
import { useIsLeaving } from "./hold-removal.ts";
import { DeletableRows, Section } from "./section.tsx";
import { useAddCopy } from "./use-add-copy.ts";

/**
 * The book's copies and files, and on the heading a menu with what is missing.
 * The phone cannot add an audiobook, so it says where that is done.
 */
export function InThisHouse({
  book,
  upload,
  borrowedFrom,
  showRead,
  onLeave,
}: {
  book: BookDetail;
  upload: EbookUpload;
  borrowedFrom: string | null;
  /** The head has no "Read", so an e-book's row needs its own. */
  showRead: boolean;
  /** The book is gone from the library. */
  onLeave: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["books", "common", "sync"]);
  const reachable = useServerReachable();
  // Dimmed instead of gone, so that the rows below keep their places.
  const isLeaving = useIsLeaving(book);
  const pick = usePickSheet();
  const add = useAddCopy(book, onLeave);
  useAnnounce(upload.pending && t("ebook.uploading"));
  const audio = book.files.filter((file) => file.format === "audio");
  const ebooks = book.files.filter((file) => file.format !== "audio");

  const addCopy = () =>
    pick({
      kind: "place",
      title: t("head.moveTitle"),
      subtitle: book.title,
      value: null,
      noneLabel: t("copies.noLocation"),
      allowNew: true,
      onPick: add.add,
    });
  const choose: Record<AddOption, () => void> = {
    ebook: upload.choose,
    audiobook: () => showSnackbar({ message: t("house.audiobookWhere") }),
    copy: addCopy,
    anotherCopy: addCopy,
  };

  const openAddMenu = () =>
    showActionMenu({
      title: t("house.add"),
      message: reachable ? undefined : t("sync:needsServer"),
      cancel: t("common:form.cancel"),
      actions: addOptions(book).map((option) => ({
        label: t(`house.${option}`),
        disabled:
          option !== "audiobook" &&
          (!reachable || (option === "ebook" ? upload.pending : add.pending)),
        onPress: choose[option],
      })),
    });

  return (
    <Section
      title={t("contents.title")}
      aside={
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: isLeaving }}
          disabled={isLeaving}
          onPress={openAddMenu}
          style={({ pressed }) => [
            styles.add,
            (pressed || isLeaving) && styles.pressed,
          ]}
        >
          <Text style={styles.addLabel}>{t("house.add")}</Text>
          <Chevron direction="down" />
        </Pressable>
      }
    >
      {upload.error}
      {add.error && <Text style={styles.note}>{add.error}</Text>}
      {borrowedFrom && (
        <Text style={styles.borrowed}>
          {t("house.from", { name: borrowedFrom })}
        </Text>
      )}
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
              showRead={showRead || ebooks.length > 1}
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
      {add.pending && <ActivityIndicator />}
      {upload.pending && (
        <Text style={styles.note}>{t("ebook.uploading")}</Text>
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
    borrowed: { fontSize: 15, lineHeight: 22, color: colors.ink },
    note: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  }),
);
