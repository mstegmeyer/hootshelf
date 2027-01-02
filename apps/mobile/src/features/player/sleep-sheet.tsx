import {
  countdown,
  type SleepChoice,
  type SleepTimer,
  sleepPresets,
  sleepRange,
} from "@hootshelf/core";
import { router, useIsFocused } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import {
  ownSleepMinutes,
  saveOwnSleepMinutes,
} from "../../data/sleep-minutes.ts";
import { localDb } from "../../local-db.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { ChoicePill } from "../shell/choice-pill.tsx";
import { PrimaryButton, SecondaryButton } from "../shell/form-controls.tsx";
import { SheetContent } from "../shell/sheet.tsx";
import {
  addSleepMinutes,
  setSleep,
  usePlayerSession,
} from "./player-session.ts";
import { SleepMinutes } from "./sleep-minutes.tsx";
import { useSecondsLeft } from "./use-seconds-left.ts";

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
      footer={
        <PrimaryButton
          label={t("player.sleepStartMinutes", { count: minutes })}
          onPress={start}
        />
      }
    >
      <SleepMinutes
        label={t("player.sleepOwn")}
        minutes={minutes}
        onChange={setMinutes}
      />
      <View style={styles.chips}>
        {sleepPresets.map((count) => (
          <ChoicePill
            key={count}
            label={t("player.sleepMinutes", { count })}
            selected={false}
            onPress={() => setAndClose(count)}
          />
        ))}
        <ChoicePill
          label={t("player.sleepChapter")}
          selected={false}
          onPress={() => setAndClose("chapter")}
        />
      </View>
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
            <>
              <PrimaryButton
                label={t("player.sleepDone")}
                onPress={() => router.back()}
              />
              <SecondaryButton
                label={t("player.sleepAdd", { count: sleepRange.step })}
                onPress={() => addSleepMinutes(sleepRange.step)}
              />
            </>
          )}
          <SecondaryButton
            label={t("player.sleepTurnOff")}
            onPress={() => setAndClose("off")}
          />
        </>
      }
    >
      {sleep.kind === "time" && <StopsIn until={sleep.until} />}
    </SheetContent>
  );
}

function StopsIn({ until }: { until: number }) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("audiobooks");
  const seconds = useSecondsLeft(until);
  return (
    <Text style={styles.stopsIn}>
      {t("player.sleepOn", { time: countdown(seconds * 1000) })}
    </Text>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    chips: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "center",
      gap: 8,
    },
    stopsIn: {
      textAlign: "center",
      fontSize: 22,
      lineHeight: 30,
      color: colors.ink,
      fontVariant: ["tabular-nums"],
    },
  }),
);
