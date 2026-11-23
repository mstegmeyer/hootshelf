import { Stack } from "expo-router";
import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { RefreshControl, ScrollView, StyleSheet, Text } from "react-native";
import { type LibrarySummary, librarySummary } from "../../data/library.ts";
import { colors } from "../../theme.ts";
import { useLocalData } from "../../use-local-data.ts";
import { signOut, useSession } from "../session/session.ts";
import { refresh } from "../sync/refresh.ts";

export function LibraryScreen() {
  const { t } = useTranslation(["library", "common"]);
  const name = useSession().user?.name ?? "";
  const summary = useLocalData(librarySummary);
  const [refreshing, setRefreshing] = useState(false);

  const pullToRefresh = async () => {
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: t("common:nav.library") }} />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Menu
          icon="person.crop.circle"
          accessibilityLabel={t("common:account.menu", { name })}
          title={name}
        >
          <Stack.Toolbar.MenuAction
            icon="rectangle.portrait.and.arrow.right"
            destructive
            onPress={signOut}
          >
            {t("common:account.signOut")}
          </Stack.Toolbar.MenuAction>
        </Stack.Toolbar.Menu>
        <Stack.Toolbar.Button
          icon="plus"
          accessibilityLabel={t("common:nav.addBook")}
        />
      </Stack.Toolbar>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={pullToRefresh} />
        }
      >
        <Text style={styles.summary}>{summaryText(t, summary)}</Text>
      </ScrollView>
    </>
  );
}

// As the web's Library header puts it.
function summaryText(t: TFunction<"library">, summary: LibrarySummary) {
  let text = t("books", { count: summary.books });
  if (summary.places > 0)
    text += ` ${t("inPlaces", { count: summary.places })}`;
  if (summary.lentOut > 0)
    text += ` · ${t("lentOut", { count: summary.lentOut })}`;
  return text;
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingBottom: 24 },
  summary: { fontSize: 15, lineHeight: 22, color: colors.inkMuted },
});
