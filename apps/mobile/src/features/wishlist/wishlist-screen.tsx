import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet } from "react-native";
import { usePageEnd } from "../player/mini-player.tsx";
import { readableColumn } from "../shell/layout.ts";
import { OwnWishlist } from "./own-wishlist.tsx";

/** One's whole wishlist. */
export function WishlistScreen() {
  const { t } = useTranslation("phone-people");
  const { inset, scroll } = usePageEnd();
  return (
    <>
      <Stack.Screen options={{ title: t("wishlist.title") }} />
      <ScrollView
        {...scroll}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.content, { paddingBottom: 32 + inset }]}
      >
        <OwnWishlist whole />
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  content: { ...readableColumn, padding: 16 },
});
