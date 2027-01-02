import { router, Stack } from "expo-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useAnnounce } from "../shell/announce.tsx";
import { readableColumn } from "../shell/layout.ts";
import { ModalScroll } from "../shell/modal-scroll.tsx";
import { Toolbar } from "../shell/toolbar";

/** The modal while there is no card yet. */
export function Waiting({ children }: { children: ReactNode }) {
  const { t } = useTranslation(["books", "common"]);
  return (
    <>
      <Stack.Screen options={{ title: t("add.title") }} />
      <Toolbar placement="left">
        <Toolbar.Button onPress={() => router.back()}>
          {t("common:form.cancel")}
        </Toolbar.Button>
      </Toolbar>
      <ModalScroll contentContainerStyle={styles.content}>
        {children}
      </ModalScroll>
    </>
  );
}

/** A spinner that says what it waits for, also to a screen reader. */
export function Searching({ text }: { text: string }) {
  const rows = useThemed(themedStyles);
  const colors = useColors();
  useAnnounce(text);
  return (
    <View style={rows.searching}>
      <ActivityIndicator size="small" color={colors.inkMuted} />
      <Text style={rows.text}>{text}</Text>
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    searching: { flexDirection: "row", alignItems: "center", gap: 10 },
    text: {
      flexShrink: 1,
      fontSize: 14,
      lineHeight: 20,
      color: colors.inkMuted,
    },
  }),
);

const styles = StyleSheet.create({
  content: { padding: 16, gap: 16, ...readableColumn },
});
