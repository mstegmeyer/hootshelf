import {
  type SleepChoice,
  type SleepTimer,
  sleepMinutesLeft,
  sleepPresets,
} from "@hootshelf/core";
import { router, useIsFocused } from "expo-router";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  ownSleepMinutes,
  saveOwnSleepMinutes,
} from "../../data/sleep-minutes.ts";
import { localDb } from "../../local-db.ts";
import { corners } from "../../theme.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { PrimaryButton, SecondaryButton } from "../shell/form-controls.tsx";
import { SheetContent } from "../shell/sheet.tsx";
import { setSleep, usePlayerSession } from "./player-session.ts";
import { SleepMinutes } from "./sleep-minutes.tsx";

/** The sleep timer: what to start, or what is left of the one that runs. */
export function SleepSheet() {
  const session = usePlayerSession();
  const focused = useIsFocused();
  useEffect(() => {
    if (!session && focused) router.back();
  }, [session, focused]);
  if (!session) return null;
  return session.sleep ? <RunningTimer sleep={session.sleep} /> : <NewTimer />;
}

function setAndClose(choice: SleepChoice) {
  setSleep(choice);
  router.back();
}

function NewTimer() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("audiobooks");
  const [minutes, setMinutes] = useState(() => ownSleepMinutes(localDb));
  const start = () => {
    saveOwnSleepMinutes(localDb, minutes);
    setAndClose(minutes);
  };

  return (
    <SheetContent
      title={t("player.sleep")}
      footer={<PrimaryButton label={t("player.sleepStart")} onPress={start} />}
    >
      <View style={styles.presets}>
        <View style={styles.row}>
          {sleepPresets.map((count) => (
            <Preset
              key={count}
              label={t("player.sleepMinutes", { count })}
              onPress={() => setAndClose(count)}
            />
          ))}
        </View>
        <View style={styles.row}>
          <Preset
            label={t("player.sleepChapter")}
            onPress={() => setAndClose("chapter")}
          />
        </View>
      </View>
      <View style={styles.line} />
      <SleepMinutes
        label={t("player.sleepOwn")}
        minutes={minutes}
        onChange={setMinutes}
      />
    </SheetContent>
  );
}

function RunningTimer({ sleep }: { sleep: NonNullable<SleepTimer> }) {
  const { t } = useTranslation("audiobooks");
  return (
    <SheetContent
      title={t("player.sleep")}
      subtitle={
        sleep.kind === "chapter" ? t("player.sleepOnChapter") : undefined
      }
      footer={
        <>
          {sleep.kind === "time" && (
            <PrimaryButton
              label={t("player.sleepDone")}
              onPress={() => router.back()}
            />
          )}
          <SecondaryButton
            label={t("player.sleepTurnOff")}
            onPress={() => setAndClose("off")}
          />
        </>
      }
    >
      {sleep.kind === "time" && <TimeLeft until={sleep.until} />}
    </SheetContent>
  );
}

function everySecond(tick: () => void) {
  const timer = setInterval(tick, 1000);
  return () => clearInterval(timer);
}

function TimeLeft({ until }: { until: number }) {
  const { t } = useTranslation("audiobooks");
  // A subscription, as the React Compiler would keep a number that is only
  // worked out from the clock while rendering.
  const minutes = useSyncExternalStore(everySecond, () =>
    sleepMinutesLeft(until, Date.now()),
  );
  return (
    <SleepMinutes
      label={t("player.sleepLeft")}
      minutes={minutes}
      onChange={setSleep}
    />
  );
}

function Preset({ label, onPress }: { label: string; onPress: () => void }) {
  const styles = useThemed(themedStyles);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.preset, pressed && styles.pressed]}
    >
      <Text style={styles.presetLabel}>{label}</Text>
    </Pressable>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    presets: { gap: 8 },
    row: { flexDirection: "row", gap: 8 },
    preset: {
      flex: 1,
      minHeight: 52,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: corners.button,
      backgroundColor: colors.accentTint,
    },
    presetLabel: {
      textAlign: "center",
      fontSize: 15,
      fontWeight: "600",
      color: colors.accent,
    },
    pressed: { opacity: 0.6 },
    line: { height: 1, backgroundColor: colors.border },
  }),
);
