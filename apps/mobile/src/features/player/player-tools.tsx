import {
  chapterAt,
  countdown,
  type SleepTimer,
  sleepMinutesLeft,
  timeLeft,
} from "@hootshelf/core";
import { router } from "expo-router";
import { type ReactNode, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSharedValue } from "react-native-reanimated";
import { useFormat } from "../../format.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { Arc } from "../shell/ring.tsx";
import { PlatformSymbol } from "../shell/symbol.tsx";
import { type PlayerSession, usePlayerSession } from "./player-session.ts";
import { useSpeedLabel } from "./speed-slider.tsx";
import { useSecondsLeft } from "./use-seconds-left.ts";

/** The large player's button for the speed. */
export function SpeedTool() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("audiobooks");
  const label = useSpeedLabel();
  const session = usePlayerSession();
  if (!session) return null;
  return (
    <Tool
      accessibilityLabel={`${label(session.rate)}, ${t("player.speed")}`}
      label={t("player.speed")}
      onPress={() => router.push("/player-speed")}
    >
      <Text style={styles.value} numberOfLines={1} adjustsFontSizeToFit>
        {label(session.rate)}
      </Text>
    </Tool>
  );
}

/** The large player's button for the sleep timer, which shows the time left while it runs. */
export function SleepTool() {
  const session = usePlayerSession();
  if (!session) return null;
  const { sleep } = session;
  if (sleep?.kind === "time")
    return <TimedSleep until={sleep.until} span={session.sleepSpan} />;
  return <UntimedSleep session={session} sleep={sleep} />;
}

const openSleep = () => router.push("/player-sleep");

/** No timer, or one for the end of the chapter. */
function UntimedSleep({
  session,
  sleep,
}: {
  session: PlayerSession;
  sleep: Extract<SleepTimer, { kind: "chapter" }> | null;
}) {
  const { t } = useTranslation("audiobooks");
  const colors = useColors();
  if (!sleep) {
    return (
      <Tool
        accessibilityLabel={t("player.sleep")}
        label={t("player.sleepPill")}
        onPress={openSleep}
      >
        <PlatformSymbol name="moon.zzz" size={22} color={colors.ink} />
      </Tool>
    );
  }
  const left = Math.max(0, sleep.end - session.time);
  const { start, end } = chapterAt(session.line, session.time);
  return (
    <Tool
      accessibilityLabel={t("player.sleepOnChapter")}
      label={countdown(timeLeft(left, session.rate))}
      onPress={openSleep}
    >
      <Moon share={left / Math.max(1, end - start)} />
    </Tool>
  );
}

/** A component of its own, so that only it is drawn again each second. */
function TimedSleep({ until, span }: { until: number; span: number }) {
  const { t } = useTranslation("audiobooks");
  const format = useFormat();
  const seconds = useSecondsLeft(until);
  return (
    <Tool
      // Whole minutes, so that a screen reader's words change once a minute.
      accessibilityLabel={t("player.sleepOn", {
        time: format.length(sleepMinutesLeft(until, Date.now()) * 60_000),
      })}
      label={countdown(seconds * 1000)}
      onPress={openSleep}
    >
      <Moon share={(seconds * 1000) / Math.max(1, span)} />
    </Tool>
  );
}

const moonSize = 30;

/** The moon in a ring of which `share` is left. */
function Moon({ share }: { share: number }) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const left = useSharedValue(share);
  useEffect(() => {
    left.value = Math.min(1, share);
  }, [share, left]);
  return (
    <View style={styles.moon}>
      <View style={StyleSheet.absoluteFill}>
        <Arc share={left} color={colors.amber} size={moonSize} line={3} />
      </View>
      <PlatformSymbol name="moon.zzz" size={15} color={colors.ink} />
    </View>
  );
}

/** One of the three buttons under the thumb. */
export function Tool({
  label,
  accessibilityLabel,
  selected,
  onPress,
  children,
}: {
  label: string;
  accessibilityLabel: string;
  /** For one that switches something on and off. */
  selected?: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  const styles = useThemed(themedStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tool,
        (pressed || selected) && styles.pressed,
      ]}
    >
      <View style={styles.sign}>{children}</View>
      <Text style={styles.label} numberOfLines={1} adjustsFontSizeToFit>
        {label}
      </Text>
    </Pressable>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    tool: {
      minWidth: 84,
      maxWidth: 120,
      minHeight: 62,
      alignItems: "center",
      justifyContent: "center",
      gap: 4,
      paddingHorizontal: 4,
      borderRadius: 20,
    },
    pressed: { backgroundColor: colors.accentTint },
    sign: {
      minHeight: moonSize,
      alignItems: "center",
      justifyContent: "center",
    },
    value: {
      fontSize: 17,
      fontWeight: "700",
      color: colors.ink,
      fontVariant: ["tabular-nums"],
    },
    label: {
      fontSize: 14,
      lineHeight: 19,
      fontWeight: "600",
      color: colors.ink,
      fontVariant: ["tabular-nums"],
    },
    moon: {
      width: moonSize,
      height: moonSize,
      alignItems: "center",
      justifyContent: "center",
    },
  }),
);
