import { toIsoDate } from "@hootshelf/core";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { setReadingStatus } from "../../data/queue.ts";
import {
  answerJustLooking,
  offersToStart,
} from "../../data/reader-question.ts";
import { localDb } from "../../local-db.ts";
import { useLocalData } from "../../use-local-data.ts";
import { Glass } from "../reader/controls.tsx";
import { useSession } from "../session/session.ts";
import { readableColumn } from "../shell/layout.ts";
import type { Palette } from "../shell/palette.ts";
import { showSnackbar } from "../shell/snackbar.tsx";
import { saveChange } from "../sync/save-change.ts";
import { dropClearing } from "./clear-status.ts";
import { useReadingRefusal } from "./refusal.ts";

/** Starts reading the book; answers whether that was saved. */
export function useStartReadThrough() {
  const refusalMessage = useReadingRefusal();
  return (bookId: string) => {
    dropClearing(bookId);
    const refused = saveChange((db, actor) =>
      setReadingStatus(db, actor, {
        bookId,
        status: "reading",
        date: toIsoDate(new Date()),
      }),
    );
    if (refused) {
      showSnackbar({ message: refusalMessage(refused), tone: "error" });
    }
    return !refused;
  };
}

/** Whether the start bar shows for a book, and how to answer it with no. */
export function useStartOffer(bookId: string) {
  const userId = useSession().user?.id ?? "";
  const shown = useLocalData((db) => offersToStart(db, userId, bookId));
  return {
    shown,
    dismiss: () => answerJustLooking(localDb, userId, bookId),
  };
}

/** Asks whether a book opened without a read-through is being read, which would start one. */
export function StartBar({
  question,
  confirmLabel,
  dismissLabel,
  palette,
  onStart,
  onDismiss,
}: {
  question: string;
  confirmLabel: string;
  /** This answer is remembered. */
  dismissLabel: string;
  palette: Palette;
  onStart(): void;
  onDismiss(): void;
}) {
  return (
    <Glass palette={palette} style={[styles.card, readableColumn]}>
      <Text style={[styles.question, { color: palette.ink }]}>{question}</Text>
      <View style={styles.answers}>
        <Pressable
          accessibilityRole="button"
          onPress={onDismiss}
          style={({ pressed }) => [
            styles.answer,
            styles.quiet,
            { borderColor: palette.line },
            pressed && styles.pressed,
          ]}
        >
          <Text style={[styles.answerText, { color: palette.ink }]}>
            {dismissLabel}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={onStart}
          style={({ pressed }) => [
            styles.answer,
            { backgroundColor: palette.accent },
            pressed && styles.pressed,
          ]}
        >
          <Text style={[styles.answerText, { color: palette.page }]}>
            {confirmLabel}
          </Text>
        </Pressable>
      </View>
    </Glass>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 18, padding: 12, gap: 10 },
  question: {
    fontSize: 17,
    fontWeight: "600",
    textAlign: "center",
  },
  answers: { flexDirection: "row", gap: 8 },
  // The longer answer gets the wider button, so that neither wraps while both fit.
  answer: {
    flexGrow: 1,
    flexShrink: 1,
    minHeight: 44,
    borderRadius: 22,
    paddingHorizontal: 12,
    paddingVertical: 8,
    justifyContent: "center",
  },
  quiet: { borderWidth: 1 },
  answerText: { fontSize: 15, fontWeight: "600", textAlign: "center" },
  pressed: { opacity: 0.5 },
});
