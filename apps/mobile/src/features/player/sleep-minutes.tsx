import {
  nearestSleepMinutes,
  sleepRange,
  typedSleepMinutes,
} from "@hootshelf/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { fonts } from "../../theme.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";

/**
 * The minutes of a sleep timer that is not running, to type or to change in
 * steps. A typed number counts at once, as the iPhone's number pad has no key
 * to finish with.
 */
export function SleepMinutes({
  label,
  minutes,
  onChange,
}: {
  label: string;
  minutes: number;
  onChange: (minutes: number) => void;
}) {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const { t } = useTranslation("audiobooks");
  // What was typed while the field has the focus. It starts empty, with the
  // minutes behind it: selecting them instead can come after the first digit,
  // which then joins them.
  const [typed, setTyped] = useState<string | null>(null);

  const step = (by: number) => {
    const next = nearestSleepMinutes(minutes + by);
    if (typed !== null) setTyped("");
    onChange(next);
  };
  const type = (text: string) => {
    const next = typedSleepMinutes(text);
    setTyped(next === null ? "" : String(next));
    if (next !== null) onChange(next);
  };

  return (
    <View style={styles.group}>
      <View style={styles.row}>
        <StepButton
          label={`−${sleepRange.step}`}
          accessibilityLabel={t("player.sleepLess", { count: sleepRange.step })}
          disabled={minutes <= sleepRange.min}
          onPress={() => step(-sleepRange.step)}
        />
        <View style={styles.field}>
          <TextInput
            accessibilityLabel={label}
            keyboardType="number-pad"
            maxLength={3}
            clearTextOnFocus
            placeholder={String(minutes)}
            placeholderTextColor={colors.inkMuted}
            value={typed ?? String(minutes)}
            onFocus={() => setTyped("")}
            onBlur={() => setTyped(null)}
            onChangeText={type}
            // At the largest text sizes three digits still fit between the buttons.
            maxFontSizeMultiplier={1.2}
            style={styles.number}
          />
          <Text style={styles.unit}>{t("player.sleepUnit")}</Text>
        </View>
        <StepButton
          label={`+${sleepRange.step}`}
          accessibilityLabel={t("player.sleepMore", { count: sleepRange.step })}
          disabled={minutes >= sleepRange.max}
          onPress={() => step(sleepRange.step)}
        />
      </View>
      <Text style={styles.hint}>{t("player.sleepType")}</Text>
    </View>
  );
}

function StepButton({
  label,
  accessibilityLabel,
  disabled,
  onPress,
}: {
  label: string;
  accessibilityLabel: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const styles = useThemed(themedStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.step,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      <Text style={styles.stepLabel}>{label}</Text>
    </Pressable>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    group: { gap: 10 },
    row: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    field: {
      flexShrink: 1,
      alignItems: "center",
      paddingHorizontal: 6,
      borderBottomWidth: 2,
      borderBottomColor: colors.accent,
    },
    number: {
      minWidth: 84,
      padding: 0,
      textAlign: "center",
      fontFamily: fonts.title,
      fontSize: 64,
      color: colors.ink,
      fontVariant: ["tabular-nums"],
    },
    unit: { fontSize: 15, lineHeight: 20, color: colors.inkMuted },
    step: {
      minWidth: 56,
      minHeight: 56,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: colors.control,
      borderRadius: 28,
    },
    stepLabel: { fontSize: 18, fontWeight: "600", color: colors.ink },
    pressed: { opacity: 0.6 },
    disabled: { opacity: 0.4 },
    hint: {
      textAlign: "center",
      fontSize: 13,
      lineHeight: 18,
      color: colors.inkMuted,
    },
  }),
);
