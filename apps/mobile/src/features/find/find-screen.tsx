import {
  router,
  Stack,
  useFocusEffect,
  useLocalSearchParams,
  usePathname,
} from "expo-router";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useTranslation } from "react-i18next";
import {
  BackHandler,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { SearchBarCommands } from "react-native-screens";
import { useColors } from "../../use-colors.ts";
import { addedCount, subscribeAdding } from "../add/adding.ts";
import { usePageEnd } from "../player/mini-player.tsx";
import { useAboveKeyboard } from "../shell/above-keyboard.ts";
import { pageMargin, readableColumn } from "../shell/layout.ts";
import { useHasSideBar } from "../shell/side-space.tsx";
import { PlatformSymbol } from "../shell/symbol.tsx";
import { Toolbar } from "../shell/toolbar";
import { NotLoaded } from "../sync/not-loaded.tsx";
import { useLoadState } from "../sync/refresh.ts";
import { stillBorrowing } from "./borrowing.ts";
import { FindResults } from "./find-results.tsx";
import { FindStart } from "./find-start.tsx";

const isAndroid = process.env.EXPO_OS === "android";
/** iOS keeps an iPhone's search field above the keyboard, over the page. */
const searchFieldRoom =
  !isAndroid && !(Platform.OS === "ios" && Platform.isPad) ? 64 : 0;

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
  const hasSideBar = useHasSideBar();
  const { inset, scroll } = usePageEnd(aboveKeyboard.onScroll);
  const searchBar = useRef<SearchBarCommands>(null);
  // Undefined while no search is open.
  const [q, setQ] = useState<string>();
  const searching = q !== undefined;

  const {
    q: asked,
    own,
    search,
  } = useLocalSearchParams<{ q?: string; own?: string; search?: string }>();
  // "Add a borrowed book", or words from a shared page: whose the next book is,
  // and how many books had been added when that arrived.
  const [held, setHeld] = useState<{ own: string; since: number }>();
  const added = useSyncExternalStore(subscribeAdding, addedCount);
  const pathname = usePathname();
  if (held && !stillBorrowing(held.since, added, pathname)) {
    setHeld(undefined);
  }
  useEffect(() => {
    if (!own) return;
    setHeld({ own, since: addedCount() });
    router.setParams({ own: undefined });
  }, [own]);
  useEffect(() => {
    if (!search) return;
    // The header gets its field a moment after the tab shows.
    const timer = setTimeout(() => {
      searchBar.current?.focus();
      router.setParams({ search: undefined });
    }, 400);
    return () => clearTimeout(timer);
  }, [search]);
  const leaveSearch = () => {
    setQ(undefined);
    setHeld(undefined);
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
          setHeld(undefined);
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
      {/* iOS would draw it twice in an iPhone Duo's side bar. */}
      {!hasSideBar && (
        <Toolbar placement="right">
          <Toolbar.Button
            icon="barcode.viewfinder"
            accessibilityLabel={t("scan")}
            onPress={() => router.navigate("/scan")}
          />
        </Toolbar>
      )}
      <ScrollView
        {...aboveKeyboard}
        {...scroll}
        contentInsetAdjustmentBehavior="automatic"
        // So that the end of the list can be looked at above the keyboard.
        keyboardDismissMode="none"
        contentContainerStyle={{
          ...readableColumn,
          padding: pageMargin,
          paddingBottom: 24 + inset + (searching ? searchFieldRoom : 0),
          gap: 24,
        }}
      >
        {held?.own === "borrowed" && (
          <View style={styles.borrowing}>
            <Text style={[styles.borrowingText, { color: colors.ink }]}>
              {t("borrowing")}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("stopBorrowing")}
              onPress={() => setHeld(undefined)}
              style={styles.stop}
            >
              <PlatformSymbol name="xmark" size={16} color={colors.inkMuted} />
            </Pressable>
          </View>
        )}
        {q?.trim() ? (
          <FindResults q={q.trim()} own={held?.own} />
        ) : (
          <FindStart own={held?.own} />
        )}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  borrowing: { flexDirection: "row", alignItems: "center", gap: 8 },
  borrowingText: { flex: 1, fontSize: 15, lineHeight: 20 },
  stop: {
    minWidth: 44,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
});
