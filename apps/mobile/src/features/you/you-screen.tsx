import { router, useLocalSearchParams } from "expo-router";
import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import {
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { activityCount } from "../../data/activity.ts";
import { corners } from "../../theme.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useTransfers } from "../downloads/files.ts";
import { GenreList } from "../genres/genre-list.tsx";
import { useErrorMessage } from "../server/call.ts";
import { useSession } from "../session/session.ts";
import { useAboveKeyboard } from "../shell/above-keyboard.ts";
import { Chevron } from "../shell/chevron.tsx";
import { feel } from "../shell/feel.ts";
import {
  ordinaryTextScale,
  pageMargin,
  readableColumn,
} from "../shell/layout.ts";
import { useSheetBottom } from "../shell/sheet.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { PlatformSymbol } from "../shell/symbol.tsx";
import { titleFont } from "../shell/title-font.ts";
import { useHeld } from "../sync/held.ts";
import { useAskWhenAway } from "../sync/refresh.ts";
import { AboutTab } from "./about-tab.tsx";
import { Avatar } from "./avatar.tsx";
import { HouseholdTab } from "./household-tab.tsx";
import { ListeningTab } from "./listening-tab.tsx";
import { nameSaver } from "./name-saver.ts";
import { openActivity } from "./open-you.ts";
import { TabGrid } from "./tab-grid.tsx";
import { parseYouTab, type YouTab } from "./tabs.ts";
import { ThisPhoneTab } from "./this-phone-tab.tsx";
import { YouTab as OwnTab } from "./you-tab.tsx";

const contents: Record<YouTab, () => ReactNode> = {
  you: OwnTab,
  listening: ListeningTab,
  phone: ThisPhoneTab,
  household: HouseholdTab,
  genres: GenreList,
  about: AboutTab,
};

/** A window lower than this has no room left below a head that stays. */
const roomyHeight = 560;

/** Your settings, the household's and the phone's, all behind your picture. */
export function YouScreen() {
  useAskWhenAway();
  const styles = useThemed(themedStyles);
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState(() => parseYouTab(params.tab));
  const { top } = useSafeAreaInsets();
  const bottom = useSheetBottom();
  const { height, fontScale } = useWindowDimensions();
  const { ref, ...aboveKeyboard } = useAboveKeyboard();
  useNameKeptOnLeaving();

  const choose = (next: YouTab) => {
    if (next === tab) return;
    void nameSaver.save();
    feel("tick");
    setTab(next);
    ref.current?.scrollTo({ y: 0, animated: false });
  };

  const head = (
    <View style={styles.head}>
      <Head />
      <ActivityRow />
      <TabGrid tab={tab} onChoose={choose} />
    </View>
  );
  const headStays = fontScale <= ordinaryTextScale && height >= roomyHeight;
  const Content = contents[tab];

  return (
    <View
      // iOS lets a sheet begin below the clock.
      style={[
        styles.screen,
        process.env.EXPO_OS === "android" && { paddingTop: top },
      ]}
    >
      {headStays && head}
      <ScrollView
        ref={ref}
        {...aboveKeyboard}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingBottom: bottom + 32 }}
      >
        {!headStays && head}
        <Animated.View
          key={tab}
          entering={FadeIn.duration(160)}
          style={styles.content}
        >
          <Content />
        </Animated.View>
      </ScrollView>
    </View>
  );
}

function Head() {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("common");
  const { user, server } = useSession();
  return (
    <View style={styles.person}>
      {user && <Avatar id={user.id} name={user.name} size={52} />}
      <View style={styles.names}>
        <Text style={styles.name} accessibilityRole="header" numberOfLines={2}>
          {user?.name}
        </Text>
        <Text style={styles.host} numberOfLines={1}>
          {server?.replace(/^https?:\/\//, "")}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("form.close")}
        onPress={() => router.back()}
        style={({ pressed }) => [styles.close, pressed && styles.pressed]}
      >
        <PlatformSymbol name="xmark" size={15} color={colors.inkMuted} />
      </Pressable>
    </View>
  );
}

/** The way to what needs a look, while there is something. */
function ActivityRow() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("sync");
  const { has } = useHeld();
  const count =
    useLocalData((db) => activityCount(db, has)) + useTransfers().length;
  if (count === 0) return null;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={openActivity}
      style={({ pressed }) => [styles.activity, pressed && styles.pressed]}
    >
      <Text style={styles.activityText}>{t("activity.count", { count })}</Text>
      <Chevron direction="right" />
    </Pressable>
  );
}

/**
 * Saves a typed name also when the page closes, however that happens, or when
 * the app is left. A refusal comes at the bottom then, where it is in sight.
 */
function useNameKeptOnLeaving() {
  const { t } = useTranslation("you");
  const errorMessage = useErrorMessage();
  const message = (error: Error) =>
    t("nameNotSaved", { reason: errorMessage(error) });
  const latest = useRef(message);
  useLayoutEffect(() => {
    latest.current = message;
  });
  useEffect(() => {
    const close = nameSaver.open((error) =>
      showSnackbar({ message: latest.current(error), tone: "error" }),
    );
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background") void nameSaver.save();
    });
    return () => {
      subscription.remove();
      close();
    };
  }, []);
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    screen: { flex: 1 },
    head: {
      ...readableColumn,
      gap: 14,
      paddingHorizontal: pageMargin,
      paddingTop: 16,
      paddingBottom: 8,
    },
    content: {
      ...readableColumn,
      paddingHorizontal: pageMargin,
      paddingTop: 10,
    },
    person: { flexDirection: "row", alignItems: "center", gap: 14 },
    names: { flex: 1 },
    name: { ...titleFont, fontSize: 24, lineHeight: 30, color: colors.ink },
    host: { fontSize: 15, lineHeight: 20, color: colors.inkMuted },
    close: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.chip,
    },
    pressed: { opacity: 0.5 },
    activity: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 48,
      paddingVertical: 10,
      paddingHorizontal: 16,
      borderRadius: corners.card,
      backgroundColor: colors.lentTint,
    },
    activityText: { flex: 1, fontSize: 16, lineHeight: 22, color: colors.ink },
  }),
);
