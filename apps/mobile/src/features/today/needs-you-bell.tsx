import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View } from "react-native";
import { todayNeeds } from "../../data/today.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useToday } from "../../use-today.ts";
import { isStatusBarLight } from "../shell/status-bar.ts";
import { PlatformSymbol } from "../shell/symbol.tsx";
import { useHeld } from "../sync/held.ts";
import { bell } from "./needs-you-bubble.tsx";

/** Shows only while something waits for you, and opens what it is. */
export function NeedsYouBell({ color }: { color: string }) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("today");
  const today = useToday();
  const { has } = useHeld();
  const count = useLocalData((db) => todayNeeds(db, today, has).length);
  if (count === 0) return null;
  return (
    <Pressable
      ref={bell}
      accessibilityRole="button"
      accessibilityLabel={t("needs.bell", { count })}
      // Not `push`, which a second tap would make open another one on top.
      onPress={() =>
        router.navigate({
          pathname: "/needs-you",
          params: { clock: isStatusBarLight() ? "light" : undefined },
        })
      }
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <PlatformSymbol name="bell" size={23} color={color} />
      <View style={styles.dot} />
    </Pressable>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    button: {
      width: 44,
      height: 44,
      alignItems: "center",
      justifyContent: "center",
    },
    pressed: { opacity: 0.6 },
    dot: {
      position: "absolute",
      top: 10,
      right: 11,
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor: colors.amber,
    },
  }),
);
