import { router, Stack } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { listToAdd, removeToAdd, type ToAddEntry } from "../../data/to-add.ts";
import { isToday, useFormat } from "../../format.ts";
import { localDb } from "../../local-db.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { getAdded, useAdded } from "../books/added.ts";
import { NoneBox } from "../books/section.tsx";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { RowButton, TextButton } from "../shell/form-controls.tsx";
import { readableColumn } from "../shell/layout.ts";
import { Toolbar } from "../shell/toolbar";
import { useServerReachable } from "../sync/refresh.ts";
import { useDescribeDestination } from "./destination.ts";

/**
 * The books scanned while the server could not be reached, each with where
 * it goes. Once the server answers, each is confirmed against what the
 * catalogues say, or discarded.
 */
export function ToAddScreen() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("scan");
  const entries = useLocalData(listToAdd);
  const reachable = useServerReachable();
  // Only what was added from here, not what the scanner added before.
  const [countBefore] = useState(() => getAdded().count);
  const added = useAdded();

  return (
    <>
      <Stack.Screen options={{ title: t("toAdd.title") }} />
      <Toolbar placement="right">
        <Toolbar.Button variant="done" onPress={() => router.back()}>
          {t("done")}
        </Toolbar.Button>
      </Toolbar>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
      >
        {added.count > countBefore && added.message && (
          <Text style={styles.added} accessibilityLiveRegion="polite">
            {added.message}
          </Text>
        )}
        {entries.length === 0 ? (
          <NoneBox text={t("toAdd.empty")} />
        ) : (
          <>
            <Text style={styles.intro}>{t("toAdd.intro")}</Text>
            {!reachable && <NeedsServerHint />}
            {entries.map((entry) => (
              <Entry key={entry.seq} entry={entry} reachable={reachable} />
            ))}
          </>
        )}
      </ScrollView>
    </>
  );
}

function Entry({
  entry,
  reachable,
}: {
  entry: ToAddEntry;
  reachable: boolean;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("scan");
  const format = useFormat();
  const describe = useDescribeDestination();

  return (
    <View style={styles.card}>
      <View style={styles.details}>
        <Text style={styles.isbn}>
          {t("offline.isbn", { isbn: entry.isbn13 })}
        </Text>
        <Text style={styles.destination}>{describe(entry.destination)}</Text>
        <Text style={styles.scanned}>
          {isToday(entry.scannedAt)
            ? t("toAdd.scannedToday", { time: format.time(entry.scannedAt) })
            : t("toAdd.scannedOn", { date: format.dateTime(entry.scannedAt) })}
        </Text>
      </View>
      <View style={styles.actions}>
        <TextButton
          label={t("toAdd.discard")}
          danger
          onPress={() => removeToAdd(localDb, entry.seq)}
        />
        <RowButton
          primary
          label={t("toAdd.confirm")}
          disabled={!reachable}
          onPress={() =>
            router.push({
              pathname: "/confirm-to-add",
              params: { entry: entry.seq },
            })
          }
        />
      </View>
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { ...readableColumn, padding: 16, paddingBottom: 32, gap: 12 },
    intro: { fontSize: 15, lineHeight: 22, color: colors.inkMuted },
    added: { fontSize: 15, lineHeight: 22, color: colors.accent },
    card: {
      paddingVertical: 14,
      paddingHorizontal: 16,
      gap: 8,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.surface,
    },
    details: { gap: 2 },
    isbn: {
      fontSize: 17,
      lineHeight: 22,
      fontWeight: "600",
      color: colors.ink,
      fontVariant: ["tabular-nums"],
    },
    destination: { fontSize: 15, lineHeight: 20, color: colors.ink },
    scanned: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
    actions: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "flex-end",
      gap: 16,
    },
  }),
);
