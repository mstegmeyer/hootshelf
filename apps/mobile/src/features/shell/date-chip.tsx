import { fromIsoDate, toIsoDate } from "@hootshelf/core";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { RefusalCode } from "../../data/queue.ts";
import type { Colors } from "../../theme.ts";
import { useColors } from "../../use-colors.ts";
import { useToday } from "../../use-today.ts";
import { showActionMenu } from "./action-menu";
import { Calendar } from "./calendar.tsx";

/**
 * A pill that says a day (`label`). A press offers today, yesterday, another
 * day from the system's picker and, with `unknown`, that nobody remembers it
 * or, as text, what else leaves the day out.
 */
export function DateChip({
  value,
  label,
  min,
  max,
  unknown = false,
  disabled = false,
  save,
  colors: given,
}: {
  value: string | null;
  label: string;
  min?: string;
  max?: string;
  unknown?: boolean | string;
  /** What is saved on the server only, dimmed while that is out of reach. */
  disabled?: boolean;
  save: (day: string | null) => RefusalCode | null | Promise<void>;
  /** For a chip on a ground that is not the app's, such as a book's room. */
  colors?: Colors;
}) {
  const appColors = useColors();
  const colors = given ?? appColors;
  const { t } = useTranslation("common");
  const today = useToday();
  const [isOpen, setOpen] = useState(false);

  const isAllowed = (day: string) =>
    (min === undefined || day >= min) && (max === undefined || day <= max);
  const dayBefore = fromIsoDate(today);
  dayBefore.setDate(dayBefore.getDate() - 1);
  const picker = {
    mode: "date" as const,
    value: fromIsoDate(value ?? today),
    minimumDate: min ? fromIsoDate(min) : undefined,
    maximumDate: max ? fromIsoDate(max) : undefined,
    onValueChange: (_: unknown, date: Date) => {
      save(toIsoDate(date));
      if (process.env.EXPO_OS !== "android") setOpen(false);
    },
  };
  const chooseAnother = () => {
    if (process.env.EXPO_OS === "android") DateTimePickerAndroid.open(picker);
    else setOpen(true);
  };
  const choose = (day: string | null) => {
    save(day);
    setOpen(false);
  };

  const press = () => {
    if (isOpen) return setOpen(false);
    const days = [
      { label: t("dayMenu.today"), day: today },
      { label: t("dayMenu.yesterday"), day: toIsoDate(dayBefore) },
    ];
    showActionMenu({
      title: label,
      cancel: t("form.cancel"),
      actions: [
        ...days
          .filter(({ day }) => isAllowed(day))
          .map(({ label, day }) => ({ label, onPress: () => choose(day) })),
        { label: t("dayMenu.other"), onPress: chooseAnother },
        ...(unknown
          ? [
              {
                label:
                  typeof unknown === "string" ? unknown : t("dayMenu.unknown"),
                onPress: () => choose(null),
              },
            ]
          : []),
      ],
    });
  };

  return (
    // The calendar needs a whole line, also where the chip stands beside others.
    <View style={[styles.box, isOpen && styles.open]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: isOpen, disabled }}
        disabled={disabled}
        onPress={press}
        style={({ pressed }) => [
          styles.chip,
          { borderColor: colors.control },
          (pressed || disabled) && styles.pressed,
        ]}
      >
        <Text style={[styles.label, { color: colors.ink }]}>{label}</Text>
      </Pressable>
      {isOpen && <Calendar {...picker} isOnRoom={given !== undefined} />}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignSelf: "stretch", alignItems: "center", gap: 8 },
  open: { width: "100%" },
  chip: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderWidth: 1,
    borderRadius: 999,
  },
  pressed: { opacity: 0.5 },
  label: { fontSize: 15, lineHeight: 20, fontWeight: "600" },
});
