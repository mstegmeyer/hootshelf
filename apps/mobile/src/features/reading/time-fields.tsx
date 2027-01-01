import { fromParts, toParts } from "@hootshelf/core";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { fonts } from "../../theme.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useSelectedOnFocus } from "../shell/selected-on-focus.ts";

type Parts = { hours: string; minutes: string; seconds: string };

const partsOf = (value: number | null): Parts => {
  if (value === null) return { hours: "", minutes: "", seconds: "" };
  const { hours, minutes, seconds } = toParts(value);
  return {
    hours: String(hours),
    minutes: String(minutes),
    seconds: String(seconds),
  };
};

/**
 * Hours, minutes and optionally seconds as one time in milliseconds, as the
 * web's time field. `large` is for the progress sheet: bigger than a form's
 * field, and narrow enough for all three to share a line. `autoFocus` puts the
 * cursor in the hours field. No return key: on iOS React Native would add a bar
 * with a Done button above the number pad, and saving is the form's to do.
 */
export function TimeFields({
  label,
  value,
  onChange,
  withSeconds = false,
  large = false,
  autoFocus = false,
  hideLabel = false,
}: {
  label: string;
  value: number | null;
  onChange: (ms: number | null) => void;
  withSeconds?: boolean;
  large?: boolean;
  autoFocus?: boolean;
  /** Where the label stands above already; a screen reader still says it. */
  hideLabel?: boolean;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("common");
  const [parts, setParts] = useState(() => partsOf(value));
  const selectedHours = useSelectedOnFocus(parts.hours);

  useEffect(() => {
    if (value !== fromParts(parts)) setParts(partsOf(value));
  }, [value, parts]);

  const change = (key: keyof Parts, text: string) => {
    const next = { ...parts, [key]: text.replace(/\D/g, "") };
    setParts(next);
    onChange(fromParts(next));
  };

  const units: { key: keyof Parts; name: string; unit: string }[] = [
    { key: "hours", name: t("time.hours"), unit: t("time.hoursUnit") },
    { key: "minutes", name: t("time.minutes"), unit: t("time.minutesUnit") },
    ...(withSeconds
      ? [
          {
            key: "seconds" as const,
            name: t("time.seconds"),
            unit: t("time.secondsUnit"),
          },
        ]
      : []),
  ];

  return (
    <View style={styles.group}>
      {!hideLabel && <Text style={styles.label}>{label}</Text>}
      <View style={[styles.line, large && styles.lineLarge]}>
        {units.map(({ key, name, unit }, index) => (
          <View key={key} style={[styles.unit, large && styles.unitLarge]}>
            <TextInput
              {...(key === "hours" && selectedHours)}
              accessibilityLabel={`${label}, ${name}`}
              value={parts[key]}
              onChangeText={(text) => change(key, text)}
              keyboardType="number-pad"
              maxLength={4}
              selectTextOnFocus
              autoFocus={autoFocus && index === 0}
              style={[styles.input, large && styles.large]}
            />
            <Text
              accessible={false}
              style={[styles.unitName, large && styles.unitNameLarge]}
            >
              {unit}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    group: { gap: 8 },
    label: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: "600",
      color: colors.ink,
    },
    line: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "baseline",
      gap: 12,
    },
    unit: { flexDirection: "row", alignItems: "baseline", gap: 6 },
    lineLarge: { gap: 8 },
    unitLarge: { gap: 4 },
    input: {
      width: 64,
      height: 44,
      paddingHorizontal: 12,
      borderWidth: 1,
      borderColor: colors.control,
      borderRadius: 10,
      backgroundColor: colors.surface,
      fontSize: 16,
      color: colors.ink,
      fontVariant: ["tabular-nums"],
    },
    large: {
      width: 56,
      height: 48,
      paddingHorizontal: 6,
      textAlign: "center",
      fontFamily: fonts.title,
      fontSize: 26,
    },
    unitName: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    unitNameLarge: { fontSize: 16, lineHeight: 22 },
  }),
);
