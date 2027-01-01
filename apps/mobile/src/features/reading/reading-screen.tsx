import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native";
import { usePageEnd, useTabBarsHeight } from "../player/mini-player.tsx";
import { useAboveKeyboard } from "../shell/above-keyboard.ts";
import { ReorderScroll } from "../shell/reorder-scroll.tsx";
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
  const tabBarsHeight = useTabBarsHeight();
  const aboveKeyboard = useAboveKeyboard();
  const { inset, scroll } = usePageEnd(aboveKeyboard.onScroll);

  return (
    <>
      <Stack.Screen options={{ title: t("nav.reading") }} />
      <ReorderScroll
        {...aboveKeyboard}
        {...scroll}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.content, { paddingBottom: 32 + inset }]}
        refreshing={refreshing}
        onRefresh={onRefresh}
        coveredBelow={tabBarsHeight}
      >
        <CurrentReading />
        <OwnWishlist />
      </ReorderScroll>
    </>
  );
}

const styles = StyleSheet.create({ content: { padding: 16, gap: 28 } });
