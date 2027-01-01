import {
  router,
  Stack,
  useFocusEffect,
  useLocalSearchParams,
} from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { BackHandler, Platform, ScrollView } from "react-native";
import type { SearchBarCommands } from "react-native-screens";
import { useColors } from "../../use-colors.ts";
import { addedCount, subscribeAdding } from "../add/adding.ts";
import { usePageEnd } from "../player/mini-player.tsx";
import { useAboveKeyboard } from "../shell/above-keyboard.ts";
import { pageMargin, readableColumn } from "../shell/layout.ts";
import { Toolbar } from "../shell/toolbar";
import { NotLoaded } from "../sync/not-loaded.tsx";
import { useLoadState } from "../sync/refresh.ts";
import { FindResults } from "./find-results.tsx";
import { FindStart } from "./find-start.tsx";

const isAndroid = process.env.EXPO_OS === "android";

/** The one field that finds your books and adds new ones. */
export function FindScreen() {
  const { t } = useTranslation("find");
  const state = useLoadState();
  return state === "loaded" ? (
    <Find />
  ) : (
    <NotLoaded state={state} title={t("title")} />
  );
}

function Find() {
  const { t } = useTranslation(["find", "library"]);
  const colors = useColors();
  const aboveKeyboard = useAboveKeyboard();
  const { inset, scroll } = usePageEnd(aboveKeyboard.onScroll);
  const searchBar = useRef<SearchBarCommands>(null);
  // Undefined while no search is open.
  const [q, setQ] = useState<string>();
  const searching = q !== undefined;

  const { q: asked, own } = useLocalSearchParams<{
    q?: string;
    own?: string;
  }>();
  // "Add a borrowed book" holds until one is added or the search is left.
  const [borrowing, setBorrowing] = useState<string>();
  useEffect(() => {
    if (!own) return;
    setBorrowing(own);
    router.setParams({ own: undefined });
  }, [own]);
  useEffect(() => {
    const since = addedCount();
    return subscribeAdding(() => {
      if (addedCount() > since) setBorrowing(undefined);
    });
  }, []);
  const leaveSearch = () => {
    setQ(undefined);
    setBorrowing(undefined);
  };
  useEffect(() => {
    if (!asked) return;
    setQ(asked);
    searchBar.current?.setText(asked);
    // So that the same words can be asked for again.
    router.setParams({ q: undefined });
  }, [asked]);

  // Android opens no field with the tab, and its Back does not close one.
  // Read when the tab shows, so that coming back from a result to a search
  // does not open the keyboard again.
  const isSearching = useRef(false);
  isSearching.current = searching;
  useFocusEffect(
    useCallback(() => {
      if (!isAndroid || isSearching.current) return;
      // The header gets its field a moment after the tab shows.
      const timer = setTimeout(() => searchBar.current?.focus(), 200);
      return () => clearTimeout(timer);
    }, []),
  );
  useFocusEffect(
    useCallback(() => {
      if (!isAndroid || !searching) return;
      const subscription = BackHandler.addEventListener(
        "hardwareBackPress",
        () => {
          searchBar.current?.cancelSearch();
          setQ(undefined);
          setBorrowing(undefined);
          return true;
        },
      );
      return () => subscription.remove();
    }, [searching]),
  );

  return (
    <>
      <Stack.Screen options={{ title: t("title") }} />
      <Stack.SearchBar
        ref={searchBar}
        placeholder={t("library:searchPlaceholder")}
        autoCapitalize="none"
        // Android paints the field in its own colours: white typed text that
        // vanishes on the light field, and a dim hint and icons.
        textColor={isAndroid ? colors.ink : undefined}
        hintTextColor={colors.inkMuted}
        headerIconColor={colors.inkMuted}
        shouldShowHintSearchIcon={false}
        hideWhenScrolling={false}
        // An iPad would put the field among the bar's buttons.
        placement={
          Platform.OS === "ios" && Platform.isPad ? "stacked" : "automatic"
        }
        onChangeText={(event) => setQ(event.nativeEvent.text)}
        onCancelButtonPress={leaveSearch}
        onClose={leaveSearch}
      />
      <Toolbar placement="right">
        <Toolbar.Button
          icon="barcode.viewfinder"
          accessibilityLabel={t("scan")}
          onPress={() => router.navigate("/scan")}
        />
      </Toolbar>
      <ScrollView
        {...aboveKeyboard}
        {...scroll}
        contentInsetAdjustmentBehavior="automatic"
        // So that the end of the list can be looked at above the keyboard.
        keyboardDismissMode="none"
        contentContainerStyle={{
          ...readableColumn,
          padding: pageMargin,
          paddingBottom: 24 + inset,
          gap: 24,
        }}
      >
        {q?.trim() ? (
          <FindResults q={q.trim()} own={borrowing} />
        ) : (
          <FindStart own={borrowing} />
        )}
      </ScrollView>
    </>
  );
}
