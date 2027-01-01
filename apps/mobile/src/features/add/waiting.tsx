import { router, Stack } from "expo-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native";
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

const styles = StyleSheet.create({
  content: { padding: 16, gap: 16, ...readableColumn },
});
