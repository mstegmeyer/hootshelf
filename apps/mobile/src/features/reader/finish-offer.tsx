import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { seeLastPage } from "../../data/reader-question.ts";
import { getMyReading } from "../../data/reading.ts";
import { localDb } from "../../local-db.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useIsCleared } from "../reading/clear-status.ts";
import { useReadingRefusal } from "../reading/refusal.ts";
import { useFinish } from "../reading/use-finish.ts";
import { useSession } from "../session/session.ts";
import { readableColumn } from "../shell/layout.ts";
import type { Palette } from "../shell/palette.ts";
import { showSnackbar } from "../shell/snackbar.tsx";
import { PlatformSymbol } from "../shell/symbol.tsx";
import { Glass } from "./controls.tsx";
import { useReaderSession } from "./reader-session.ts";

/** On the last page of a book being read, once for each read-through. */
export function FinishOffer({ palette }: { palette: Palette }): ReactNode {
  const { t } = useTranslation("reader");
  const session = useReaderSession();
  const userId = useSession().user?.id ?? "";
  const bookId = session?.bookId ?? "";
  const current = useLocalData((db) =>
    getMyReading(db, userId, bookId),
  )?.current;
  const isCleared = useIsCleared();
  const isReading = current?.status === "reading" && !isCleared(current);
  const isThere = Boolean(session?.atEnd) && isReading;
  const [shown, setShown] = useState(false);
  const finish = useFinish();
  const refusalMessage = useReadingRefusal();

  useEffect(() => {
    setShown(isThere && seeLastPage(localDb, userId, bookId));
  }, [isThere, userId, bookId]);

  if (!shown || !isThere) return null;
  return (
    <Glass palette={palette} style={[styles.card, readableColumn]}>
      <View style={styles.line}>
        <Text style={[styles.text, { color: palette.ink }]}>
          {t("lastPage")}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("close")}
          onPress={() => setShown(false)}
          style={({ pressed }) => [styles.cross, pressed && styles.pressed]}
        >
          <PlatformSymbol name="xmark" size={16} color={palette.ink} />
        </Pressable>
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          const { refused } = finish({ id: bookId }, { status: "reading" });
          if (refused) {
            showSnackbar({ message: refusalMessage(refused), tone: "error" });
          }
        }}
        style={({ pressed }) => [
          styles.finish,
          { backgroundColor: palette.accent },
          pressed && styles.pressed,
        ]}
      >
        <Text style={[styles.finishText, { color: palette.page }]}>
          {t("finishBook")}
        </Text>
      </Pressable>
    </Glass>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 18, padding: 12, gap: 8 },
  line: { flexDirection: "row", alignItems: "center", gap: 8 },
  text: { flex: 1, fontSize: 17, fontWeight: "600", paddingLeft: 4 },
  cross: {
    width: 44,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  finish: {
    minHeight: 44,
    borderRadius: 22,
    paddingHorizontal: 12,
    paddingVertical: 8,
    justifyContent: "center",
  },
  finishText: { fontSize: 15, fontWeight: "600", textAlign: "center" },
  pressed: { opacity: 0.5 },
});
