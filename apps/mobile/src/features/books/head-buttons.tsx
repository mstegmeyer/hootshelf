import { headButtons } from "@hootshelf/core";
import { router } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { ebookToOpen } from "../../data/downloads.ts";
import type { BookDetail } from "../../data/library.ts";
import { type LoanItem, listLoans } from "../../data/loans.ts";
import { lightColors } from "../../theme.ts";
import { useColors } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { cancelDownload } from "../downloads/files.ts";
import { useFileDownload } from "../downloads/open-buttons.tsx";
import { openLoan } from "../loans/loan-sheet.tsx";
import { useReturnLoan } from "../loans/return-button.tsx";
import { useIsListening } from "../player/open-audiobook.ts";
import type { BookStatus } from "../reading/book-reading.tsx";
import { ActionButton, ActionReason } from "../shell/action-button.tsx";
import { mainButtonHeight } from "../shell/form-controls.tsx";
import { largeTextScale } from "../shell/layout.ts";
import { usePickSheet } from "../shell/use-pick-sheet.ts";
import { useServerReachable } from "../sync/refresh.ts";
import { useListenButton, useReadButton } from "./open-actions.tsx";
import { useAddCopy } from "./use-add-copy.ts";

type BookFile = BookDetail["files"][number];
const white = lightColors.white;

/** The head's two buttons: the next thing to do, and one beside it. */
export function HeadButtons({
  book,
  status,
  room,
}: {
  book: BookDetail;
  status: BookStatus;
  room: string;
}) {
  const { t } = useTranslation([
    "books",
    "reading",
    "reader",
    "today",
    "loans",
    "sync",
  ]);
  const { fontScale } = useWindowDimensions();
  const reachable = useServerReachable();
  const ebookId = useLocalData((db) => ebookToOpen(db, book.id));
  const loans = useLocalData(
    (db) => listLoans(db, "lent", { bookId: book.id }).items,
  );
  /** Keeps "It's back" in its place while it offers "Undo". */
  const [justReturned, setJustReturned] = useState<LoanItem>();
  const pick = usePickSheet();
  const add = useAddCopy(book);

  const audio = book.files.find((file) => file.format === "audio");
  const ebook = book.files.find((file) => file.id === ebookId);
  // "It's back" and "More time" mean the same loan: one with a day first.
  const returning =
    justReturned ?? loans.find((loan) => loan.dueOn) ?? loans[0];
  const due = returning?.dueOn ? returning : undefined;
  const buttons = headButtons(book, status.shown, {
    borrowedFrom: status.data?.borrowedFrom,
    hasDueDay: due !== undefined,
    ebookOpens: ebook !== undefined,
  });
  const main = justReturned ? "back" : buttons.main;
  const stacked = fontScale > largeTextScale;

  const plain = (label: string, onPress: () => void, disabled = false) => (
    <HeadButton
      label={label}
      room={room}
      main
      disabled={disabled || status.isBookHeld}
      onPress={onPress}
    />
  );

  return (
    <View style={styles.box}>
      <View style={[styles.row, stacked && styles.stacked]}>
        {main === "back" && returning && (
          <Back
            key={returning.id}
            loan={returning}
            onReturned={() => setJustReturned(returning)}
            onOver={() => setJustReturned(undefined)}
          />
        )}
        {main === "listen" && audio && (
          <Listen
            bookId={book.id}
            file={audio}
            room={room}
            main
            plain={false}
          />
        )}
        {main === "read" && ebook && (
          <Read
            bookId={book.id}
            file={ebook}
            room={room}
            plain={audio !== undefined}
          />
        )}
        {main === "log" &&
          plain(t("today:logPages"), () =>
            router.push({ pathname: "/progress", params: { bookId: book.id } }),
          )}
        {main === "start" &&
          plain(t("reader:startReading"), () => status.choose("reading"))}
        {main === "again" &&
          plain(t("reader:readAgain"), () => status.choose("reading"))}
        {main === "get" &&
          plain(
            t("head.get"),
            () =>
              pick({
                kind: "place",
                title: t("head.moveTitle"),
                subtitle: book.title,
                value: null,
                noneLabel: t("copies.noLocation"),
                allowNew: true,
                onPick: add.add,
              }),
            !reachable || add.pending,
          )}
        {buttons.second === "listen" && audio && (
          <Listen
            bookId={book.id}
            file={audio}
            room={room}
            plain={main === "read"}
          />
        )}
        {buttons.second === "lend" && (
          <HeadButton
            label={t("loans:lend.submit")}
            room={room}
            disabled={status.isBookHeld}
            onPress={() =>
              router.push({
                pathname: "/lend",
                params: {
                  bookId: book.id,
                  copyId: book.copies.find((copy) => !copy.loan)?.id,
                },
              })
            }
          />
        )}
        {buttons.second === "moreTime" && due && !justReturned && (
          <HeadButton
            label={t("today:needs.moreTime")}
            room={room}
            onPress={() => openLoan(due.id, "book", "due")}
          />
        )}
      </View>
      {main === "get" && !reachable && (
        <Text style={styles.hint}>{t("sync:needsServer")}</Text>
      )}
      {add.error && <Text style={styles.hint}>{add.error}</Text>}
    </View>
  );
}

function HeadButton({
  label,
  spoken,
  room,
  main = false,
  disabled = false,
  onPress,
}: {
  label: string;
  spoken?: string;
  room: string;
  main?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        main ? styles.main : styles.glass,
        pressed && styles.pressed,
        disabled && styles.dimmed,
      ]}
    >
      <Text style={[styles.label, { color: main ? room : white }]}>
        {label}
      </Text>
    </Pressable>
  );
}

function Read({
  bookId,
  file,
  room,
  plain,
}: {
  bookId: string;
  file: BookFile;
  room: string;
  plain: boolean;
}) {
  const button = useReadButton(bookId, file, plain);
  const download = useFileDownload(file.id, useServerReachable());
  if (download.progress !== null) {
    return <Loading fileId={file.id} progress={download.progress} />;
  }
  return (
    <HeadButton
      label={button.label}
      spoken={button.accessibilityLabel}
      room={room}
      main
      disabled={download.openDisabled}
      onPress={button.onPress}
    />
  );
}

/** "Listen" stays while the audiobook downloads, as it streams meanwhile. */
function Listen({
  bookId,
  file,
  room,
  main = false,
  plain,
}: {
  bookId: string;
  file: BookFile;
  room: string;
  main?: boolean;
  plain: boolean;
}) {
  const button = useListenButton(bookId, file, plain);
  const reachable = useServerReachable();
  const listening = useIsListening(file.id);
  const download = useFileDownload(file.id, reachable || listening, true);
  return (
    <>
      <HeadButton
        label={button.label}
        room={room}
        main={main}
        disabled={download.openDisabled}
        onPress={button.onPress}
      />
      {download.progress !== null && (
        <Loading fileId={file.id} progress={download.progress} />
      )}
    </>
  );
}

function Loading({ fileId, progress }: { fileId: string; progress: number }) {
  const { t } = useTranslation(["downloads", "common"]);
  return (
    <View style={styles.loading}>
      <Text style={styles.loadingText}>
        {t("progress", { percent: Math.round(progress * 100) })}
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => cancelDownload(fileId)}
        style={styles.cancel}
      >
        <Text style={styles.loadingText}>{t("common:form.cancel")}</Text>
      </Pressable>
    </View>
  );
}

function Back({
  loan,
  onReturned,
  onOver,
}: {
  loan: LoanItem;
  onReturned: () => void;
  onOver: () => void;
}) {
  const colors = useColors();
  const { t } = useTranslation("loans");
  const action = useReturnLoan({ loan, onReturned, onOver });
  return (
    <View style={styles.back}>
      <ActionButton
        action={action}
        words={{ idle: t("itsBack"), done: t("returned") }}
        about={loan.book.title}
        variant="secondary"
        wide
        style={{ backgroundColor: colors.surface }}
      />
      {action.error ? (
        <View style={[styles.reason, { backgroundColor: colors.surface }]}>
          <ActionReason action={action} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignSelf: "stretch", gap: 8 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  // Wrapping, a column is only as wide as its widest button.
  stacked: {
    flexDirection: "column",
    flexWrap: "nowrap",
    alignItems: "stretch",
  },
  button: {
    minHeight: mainButtonHeight,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: mainButtonHeight / 2,
  },
  main: { flexGrow: 1, backgroundColor: white },
  glass: { backgroundColor: "rgba(255, 255, 255, 0.16)" },
  label: { fontSize: 17, lineHeight: 22, fontWeight: "600" },
  pressed: { opacity: 0.7 },
  dimmed: { opacity: 0.5 },
  loading: {
    flexGrow: 1,
    minHeight: mainButtonHeight,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingHorizontal: 20,
    borderRadius: mainButtonHeight / 2,
    backgroundColor: "rgba(255, 255, 255, 0.16)",
  },
  loadingText: { fontSize: 16, lineHeight: 22, color: white },
  cancel: { minHeight: 44, justifyContent: "center" },
  back: { flexGrow: 1, gap: 6 },
  reason: { padding: 8, borderRadius: 10 },
  hint: { fontSize: 13, lineHeight: 18, color: white, textAlign: "center" },
});
