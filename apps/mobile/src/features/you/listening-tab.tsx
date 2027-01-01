import { skipLengths } from "@hootshelf/core";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { playerSettings } from "../../data/player-settings.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { SkipButton } from "../player/controls.tsx";
import { changePlayerSettings } from "../player/settings.ts";
import { SpeedSlider, useSpeedLabel } from "../player/speed-slider.tsx";
import { SegmentedControl } from "../shell/segmented-control.tsx";
import { Lines, SwitchRow } from "./rows.tsx";

const tenHours = 10 * 60 * 60 * 1000;

/** Your settings for the audiobook player, the same on all your devices. */
export function ListeningTab() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["you", "audiobooks"]);
  const format = useFormat();
  const speedLabel = useSpeedLabel();
  const { rate, skipBack, skipForward, rewind, shake } =
    useLocalData(playerSettings);

  return (
    <Lines>
      <LengthRow
        direction="back"
        title={t("listening.skipBack")}
        seconds={skipBack}
        onChoose={(seconds) => changePlayerSettings({ skipBack: seconds })}
      />
      <LengthRow
        direction="forward"
        title={t("listening.skipForward")}
        seconds={skipForward}
        onChoose={(seconds) => changePlayerSettings({ skipForward: seconds })}
      />
      <View style={styles.setting}>
        <View style={styles.heading}>
          <Text style={styles.name}>{t("audiobooks:player.speed")}</Text>
          <Text style={styles.value}>{speedLabel(rate)}</Text>
        </View>
        <SpeedSlider rate={rate} />
        <Text style={styles.hint}>
          {t("listening.tenHours", { time: format.length(tenHours / rate) })}
        </Text>
      </View>
      <SwitchRow
        title={t("audiobooks:listening.rewind")}
        hint={t("audiobooks:listening.rewindHint")}
        value={rewind}
        onChange={(value) => changePlayerSettings({ rewind: value })}
      />
      <SwitchRow
        title={t("audiobooks:listening.shake")}
        hint={t("audiobooks:listening.shakeHint")}
        value={shake}
        onChange={(value) => changePlayerSettings({ shake: value })}
      />
    </Lines>
  );
}

/** How far a skip button goes, with the button as the player shows it. */
function LengthRow({
  direction,
  title,
  seconds,
  onChoose,
}: {
  direction: "back" | "forward";
  title: string;
  seconds: number;
  onChoose: (seconds: number) => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("audiobooks");
  return (
    <View style={styles.setting}>
      <View style={styles.heading}>
        <Text style={styles.name}>{title}</Text>
        {/* Only a picture: here there is nothing to skip in. */}
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          pointerEvents="none"
        >
          <SkipButton
            direction={direction}
            seconds={seconds}
            onPress={() => {}}
          />
        </View>
      </View>
      <SegmentedControl
        label={title}
        options={skipLengths.map((length) => ({
          value: String(length),
          label: String(length),
          accessibilityLabel: `${title}, ${t("listening.seconds", { count: length })}`,
        }))}
        value={String(seconds)}
        onChange={(value) => onChoose(Number(value))}
      />
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    setting: {
      gap: 8,
      paddingVertical: 12,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    heading: { flexDirection: "row", alignItems: "center", gap: 12 },
    name: {
      flex: 1,
      fontSize: 17,
      lineHeight: 22,
      fontWeight: "600",
      color: colors.ink,
    },
    value: {
      fontSize: 17,
      lineHeight: 22,
      color: colors.inkMuted,
      fontVariant: ["tabular-nums"],
    },
    hint: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
  }),
);
