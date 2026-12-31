import { Image } from "expo-image";
import { SymbolView } from "expo-symbols";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { queuedNext, waitingIds } from "../../data/queue-list.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";

/** Most changes are sent within this time, and a mark would only flash up. */
const markedAfter = 2000;

/** The moment up to which a change that still waits is marked, as it moves on. */
export function useMarkedUntil() {
  const [until, setUntil] = useState(() => Date.now() - markedAfter);
  const next = useLocalData((db) => queuedNext(db, until, Date.now()));
  useEffect(() => {
    if (next === null) return;
    const timer = setTimeout(
      () => setUntil(Math.max(next, Date.now() - markedAfter)),
      next + markedAfter - Date.now(),
    );
    return () => clearTimeout(timer);
  }, [next]);
  return until;
}

/**
 * The read-throughs, progress entries, loans and copies with changes that have
 * been waiting to be sent for a while. For a whole list, not for each row.
 */
export function useWaitingIds() {
  const until = useMarkedUntil();
  return useLocalData((db) => waitingIds(db, until, Date.now()));
}

/**
 * Says that a change shown here has not reached the server yet. `iconOnly`
 * is for places too narrow for the words, such as a cover.
 */
export function WaitingMark({ iconOnly = false }: { iconOnly?: boolean }) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("sync");
  const icon =
    process.env.EXPO_OS === "android" ? (
      <SymbolView
        name={{ android: "history" }}
        size={12}
        tintColor={colors.inkMuted}
      />
    ) : (
      <Image
        source="sf:clock.arrow.circlepath"
        tintColor={colors.inkMuted}
        style={styles.icon}
      />
    );
  if (iconOnly) {
    return (
      <View
        accessible
        accessibilityLabel={t("waitingMark")}
        style={styles.badge}
      >
        {icon}
      </View>
    );
  }
  return (
    <View style={styles.mark}>
      {icon}
      <Text style={styles.text}>{t("waitingMark")}</Text>
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    mark: {
      alignSelf: "flex-start",
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 8,
      borderRadius: 10,
      backgroundColor: colors.chip,
    },
    icon: { width: 12, height: 12 },
    text: {
      fontSize: 12,
      lineHeight: 18,
      fontWeight: "500",
      color: colors.inkNav,
    },
    badge: {
      position: "absolute",
      top: 6,
      right: 6,
      width: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
  }),
);
