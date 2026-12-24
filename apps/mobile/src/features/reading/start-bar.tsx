import { toIsoDate } from "@hootshelf/core";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Pressable,
  type StyleProp,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from "react-native";
import { setReadingStatus } from "../../data/queue.ts";
import {
  answerJustLooking,
  offersToStart,
} from "../../data/reader-question.ts";
import { localDb } from "../../local-db.ts";
import { useLocalData } from "../../use-local-data.ts";
import { ReaderButton } from "../reader/controls.tsx";
import { useSession } from "../session/session.ts";
import type { Palette } from "../shell/palette.ts";
import { saveChange } from "../sync/save-change.ts";
import { useReadingRefusal } from "./refusal.ts";

/** Starts reading the book; answers whether that was saved. */
export function useStartReadThrough() {
  const refusalMessage = useReadingRefusal();
  return (bookId: string) => {
    const refused = saveChange((db, actor) =>
      setReadingStatus(db, actor, {
        bookId,
        status: "reading",
        date: toIsoDate(new Date()),
      }),
    );
    if (refused) Alert.alert(refusalMessage(refused));
    return !refused;
  };
}

/** Whether the start bar shows for a book, and what closing it does. */
export function useStartOffer(bookId: string) {
  const userId = useSession().user?.id ?? "";
  const shown = useLocalData((db) => offersToStart(db, userId, bookId));
  return {
    shown,
    dismiss: () => answerJustLooking(localDb, userId, bookId),
  };
}

/** Says that a book opened without a read-through logs nothing, and offers to start one. */
export function StartBar({
  label,
  dismissLabel,
  palette,
  onStart,
  onDismiss,
  style,
}: {
  label: string;
  /** Closing the bar is remembered as "Just looking". */
  dismissLabel: string;
  palette: Palette;
  onStart(): void;
  onDismiss(): void;
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useTranslation("reading");
  return (
    <View style={[styles.bar, style]}>
      <Text style={[styles.text, { color: palette.ink }]}>
        {t("notLogging")}
      </Text>
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          onPress={onStart}
          style={({ pressed }) => [
            styles.start,
            { backgroundColor: palette.accent },
            pressed && styles.pressed,
          ]}
        >
          <Text style={[styles.startText, { color: palette.page }]}>
            {label}
          </Text>
        </Pressable>
        <ReaderButton
          label={dismissLabel}
          palette={palette}
          symbol="xmark"
          onPress={onDismiss}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // The button and the close button go below the text where one row is too narrow.
  bar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "flex-end",
    columnGap: 12,
  },
  text: { flexGrow: 1, flexShrink: 1, fontSize: 15, lineHeight: 20 },
  actions: { flexDirection: "row", alignItems: "center", gap: 4 },
  start: {
    minHeight: 36,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 8,
    justifyContent: "center",
  },
  startText: { fontSize: 15, fontWeight: "600" },
  pressed: { opacity: 0.5 },
});
