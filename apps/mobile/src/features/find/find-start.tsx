import { router } from "expo-router";
import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { whereOf } from "../../data/find.ts";
import {
  lookedAt,
  lookedAtIds,
  subscribeLookedAt,
} from "../../data/looked-at.ts";
import { listCurrent } from "../../data/reading.ts";
import { localDb } from "../../local-db.ts";
import { corners, lightColors } from "../../theme.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { heldBook } from "../books/removal.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { useSession } from "../session/session.ts";
import { ListRow } from "../shell/list-row.tsx";
import { PlatformSymbol } from "../shell/symbol.tsx";
import { titleFont } from "../shell/title-font.ts";
import { useHeld } from "../sync/held.ts";
import { useServerReachable } from "../sync/refresh.ts";
import { BookHit, hitStyles } from "./book-hit.tsx";

/** What Find offers before anything is typed. */
export function FindStart({ own }: { own?: string }) {
  const styles = useThemed(themedStyles);
  const hits = useThemed(hitStyles);
  const { t } = useTranslation("find");
  const reachable = useServerReachable();
  const userId = useSession().user?.id ?? "";
  const { has } = useHeld();
  const noted = useSyncExternalStore(subscribeLookedAt, () =>
    lookedAtIds(localDb),
  );
  const lately = useLocalData((db) => {
    const reads = new Map(
      listCurrent(db, userId).items.map((read) => [read.book.id, read]),
    );
    return lookedAt(db, userId, noted).map((item) => ({
      item,
      where: whereOf(item, reads.get(item.id)),
    }));
  }).filter(({ item }) => !has(heldBook(item.id)));
  const addBy = (tab: "upload" | "manual") =>
    router.navigate({ pathname: "/add-book", params: { tab, own } });

  return (
    <>
      <Pressable
        accessibilityRole="button"
        onPress={() => router.navigate("/scan")}
        style={({ pressed }) => [styles.scan, pressed && hits.pressed]}
      >
        <PlatformSymbol
          name="barcode.viewfinder"
          size={40}
          color={lightColors.onAccent}
          contain
        />
        <View style={styles.scanText}>
          <Text style={styles.scanTitle}>{t("scanStack")}</Text>
          <Text style={styles.scanHint}>{t("scanHint")}</Text>
        </View>
      </Pressable>
      <View style={hits.section}>
        <Text style={hits.heading} accessibilityRole="header">
          {t("otherWays")}
        </Text>
        <ListRow
          role="button"
          icon="square.and.arrow.up"
          label={t("addFile")}
          disabled={!reachable}
          onPress={() => addBy("upload")}
        />
        <ListRow
          role="button"
          icon="square.and.pencil"
          label={t("byHandRow")}
          disabled={!reachable}
          line="none"
          onPress={() => addBy("manual")}
        />
        {!reachable && <NeedsServerHint />}
      </View>
      {lately.length > 0 && (
        <View style={hits.section}>
          <Text style={hits.heading} accessibilityRole="header">
            {t("lately")}
          </Text>
          {lately.map(({ item, where }) => (
            <BookHit key={item.id} item={item} where={where} />
          ))}
        </View>
      )}
    </>
  );
}

const themedStyles = themed(() =>
  StyleSheet.create({
    // Dark green in both appearances, as the room of a book is.
    scan: {
      flexDirection: "row",
      alignItems: "center",
      gap: 16,
      padding: 20,
      borderRadius: corners.card,
      backgroundColor: lightColors.pine,
    },
    scanText: { flex: 1, gap: 2 },
    scanTitle: {
      ...titleFont,
      fontSize: 20,
      lineHeight: 26,
      color: lightColors.onAccent,
    },
    scanHint: { fontSize: 14, lineHeight: 20, color: lightColors.onAccent },
  }),
);
