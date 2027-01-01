import {
  nearestSleepMinutes,
  sleepRange,
  typedSleepMinutes,
} from "@hootshelf/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { themed, useColors, useThemed } from "../../use-colors.ts";

/**
 * The minutes of the sleep timer, to type or to change in steps, both before
 * it starts and while it runs. A typed number counts at once, as the iPhone's
 * number pad has no key to finish with.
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
      <Text style={styles.label}>{label}</Text>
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
    label: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.inkMuted,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    field: {
      flexDirection: "row",
      alignItems: "baseline",
      gap: 6,
      paddingHorizontal: 6,
      borderBottomWidth: 2,
      borderBottomColor: colors.accent,
    },
    number: {
      minWidth: 84,
      padding: 0,
      textAlign: "right",
      fontSize: 44,
      fontWeight: "600",
      color: colors.ink,
      fontVariant: ["tabular-nums"],
    },
    unit: { fontSize: 18, fontWeight: "600", color: colors.ink },
    step: {
      minWidth: 72,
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
