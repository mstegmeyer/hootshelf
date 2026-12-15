import { fromParts, toParts } from "@hootshelf/core";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { colors, fonts } from "../../theme.ts";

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
 * web's time field. `large` is the size of the page field of the progress
 * sheet. `autoFocus` puts the cursor in the hours field; `onSubmit` is what
 * the keyboard's return key does in any of the fields. `accessoryId` names an
 * iOS InputAccessoryView shown above the number pad of each field.
 */
export function TimeFields({
  label,
  value,
  onChange,
  withSeconds = false,
  large = false,
  autoFocus = false,
  onSubmit,
  accessoryId,
}: {
  label: string;
  value: number | null;
  onChange: (ms: number | null) => void;
  withSeconds?: boolean;
  large?: boolean;
  autoFocus?: boolean;
  onSubmit?: () => void;
  accessoryId?: string;
}) {
  const { t } = useTranslation("common");
  const [parts, setParts] = useState(() => partsOf(value));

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
      <Text style={styles.label}>{label}</Text>
      <View style={styles.line}>
        {units.map(({ key, name, unit }, index) => (
          <View key={key} style={styles.unit}>
            <TextInput
              accessibilityLabel={`${label}, ${name}`}
              value={parts[key]}
              onChangeText={(text) => change(key, text)}
              keyboardType="number-pad"
              maxLength={4}
              selectTextOnFocus
              autoFocus={autoFocus && index === 0}
              returnKeyType={onSubmit ? "done" : undefined}
              onSubmitEditing={onSubmit}
              inputAccessoryViewID={accessoryId}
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

const styles = StyleSheet.create({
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
    width: 84,
    height: 64,
    paddingHorizontal: 14,
    borderRadius: 12,
    fontFamily: fonts.title,
    fontSize: 36,
  },
  unitName: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
  unitNameLarge: { fontSize: 18, lineHeight: 24 },
});
