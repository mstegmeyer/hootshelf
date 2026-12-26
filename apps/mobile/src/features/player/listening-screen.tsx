import { skipLengths } from "@hootshelf/core";
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { playerSettings } from "../../data/player-settings.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { Rows } from "../books/section.tsx";
import { readableColumn } from "../shell/layout.ts";
import { SegmentedControl } from "../shell/segmented-control.tsx";
import { changePlayerSettings } from "./settings.ts";
import { SpeedSlider, useSpeedLabel } from "./speed-slider.tsx";

/** The person's settings for the audiobook player, the same on all their devices. */
export function ListeningScreen() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["audiobooks", "settings"]);
  const speedLabel = useSpeedLabel();
  const { rate, skipBack, skipForward, rewind, shake } =
    useLocalData(playerSettings);

  return (
    <>
      <Stack.Screen options={{ title: t("settings:pages.listening.title") }} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
      >
        <Rows>
          <View style={styles.adjust}>
            <View style={styles.heading}>
              <Text style={styles.name}>{t("player.speed")}</Text>
              <Text style={styles.value}>{speedLabel(rate)}</Text>
            </View>
            <SpeedSlider rate={rate} />
          </View>
        </Rows>
        <Rows>
          <LengthRow
            title={t("listening.skipBack")}
            seconds={skipBack}
            onChoose={(seconds) => changePlayerSettings({ skipBack: seconds })}
          />
          <LengthRow
            title={t("listening.skipForward")}
            seconds={skipForward}
            onChoose={(seconds) =>
              changePlayerSettings({ skipForward: seconds })
            }
            line
          />
        </Rows>
        <SwitchSetting
          title={t("listening.rewind")}
          hint={t("listening.rewindHint")}
          value={rewind}
          onChange={(value) => changePlayerSettings({ rewind: value })}
        />
        <SwitchSetting
          title={t("listening.shake")}
          hint={t("listening.shakeHint")}
          value={shake}
          onChange={(value) => changePlayerSettings({ shake: value })}
        />
      </ScrollView>
    </>
  );
}

function SwitchSetting({
  title,
  hint,
  value,
  onChange,
}: {
  title: string;
  hint: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  return (
    <View style={styles.setting}>
      <Rows>
        <View style={styles.row}>
          <Text style={styles.name}>{title}</Text>
          <Switch
            accessibilityLabel={title}
            value={value}
            onValueChange={onChange}
            trackColor={{ true: colors.accent }}
          />
        </View>
      </Rows>
      <Text style={styles.hint}>{hint}</Text>
    </View>
  );
}

/** How far a skip button goes. */
function LengthRow({
  title,
  seconds,
  onChoose,
  line = false,
}: {
  title: string;
  seconds: number;
  onChoose: (seconds: number) => void;
  line?: boolean;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("audiobooks");
  const label = (count: number) => t("listening.seconds", { count });
  return (
    <View style={[styles.adjust, line && styles.line]}>
      <View style={styles.heading}>
        <Text style={styles.name}>{title}</Text>
        <Text style={styles.value}>{label(seconds)}</Text>
      </View>
      <SegmentedControl
        label={title}
        options={skipLengths.map((length) => ({
          value: String(length),
          label: String(length),
          accessibilityLabel: `${title}, ${label(length)}`,
        }))}
        value={String(seconds)}
        onChange={(value) => onChoose(Number(value))}
      />
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { ...readableColumn, padding: 16, paddingBottom: 32, gap: 16 },
    adjust: {
      paddingHorizontal: 14,
      paddingTop: 14,
      paddingBottom: 12,
      gap: 8,
    },
    heading: { flexDirection: "row", gap: 12 },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 48,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    line: { borderTopWidth: 1, borderTopColor: colors.border },
    name: { flex: 1, fontSize: 15, lineHeight: 20, color: colors.ink },
    value: {
      fontSize: 15,
      lineHeight: 20,
      color: colors.inkMuted,
      fontVariant: ["tabular-nums"],
    },
    setting: { gap: 8 },
    hint: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
  }),
);
