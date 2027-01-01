import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { RefreshControl, ScrollView, StyleSheet } from "react-native";
import { usePageEnd } from "../player/mini-player.tsx";
import { useAboveKeyboard } from "../shell/above-keyboard.ts";
import { TwoPane } from "../shell/two-pane.tsx";
import { NotLoaded } from "../sync/not-loaded.tsx";
import { useLoadState, usePullToRefresh } from "../sync/refresh.ts";
import { OwnWishlist } from "../wishlist/own-wishlist.tsx";
import { CurrentReading } from "./current-reading.tsx";

/** What one is reading now, and the wishlist. */
export function ReadingScreen() {
  const { t } = useTranslation("common");
  const state = useLoadState();
  return (
    <TwoPane tab="reading">
      {state === "loaded" ? (
        <ReadingLists />
      ) : (
        <NotLoaded state={state} title={t("nav.reading")} />
      )}
    </TwoPane>
  );
}

function ReadingLists() {
  const { t } = useTranslation("common");
  const { refreshing, onRefresh } = usePullToRefresh();
  const aboveKeyboard = useAboveKeyboard();
  const { inset, scroll } = usePageEnd(aboveKeyboard.onScroll);

  return (
    <>
      <Stack.Screen options={{ title: t("nav.reading") }} />
      <ScrollView
        {...aboveKeyboard}
        {...scroll}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.content, { paddingBottom: 32 + inset }]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <CurrentReading />
        <OwnWishlist />
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({ content: { padding: 16, gap: 28 } });
