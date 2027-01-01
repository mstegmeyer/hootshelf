import { fromIsoDate, toIsoDate } from "@hootshelf/core";
import DateTimePicker, {
  DateTimePickerAndroid,
} from "@react-native-community/datetimepicker";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { RefusalCode } from "../../data/queue.ts";
import { type Colors, calendarTint } from "../../theme.ts";
import { useColors, useIsDark } from "../../use-colors.ts";
import { useToday } from "../../use-today.ts";
import { showActionMenu } from "./action-menu";
import { FactLine } from "./fact-line.tsx";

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
  onOpenChange,
  days: offered,
  asLine = false,
  about,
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
  /** Told when the calendar of iOS unfolds and closes; Android has a dialog. */
  onOpenChange?: (isOpen: boolean) => void;
  /** The days to pick from at once, in place of today and yesterday. */
  days?: { label: string; day: string }[];
  /** A `FactLine` in place of the pill, where a card has buttons of its own. */
  asLine?: boolean;
  /** What the day is of, for a screen reader where there are several. */
  about?: string;
  /** For a chip on a ground that is not the app's, such as a book's room. */
  colors?: Colors;
}) {
  const appColors = useColors();
  const isDark = useIsDark();
  const colors = given ?? appColors;
  const { t, i18n } = useTranslation("common");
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
      // Saved first: whoever hears that it closed has the day by then.
      if (process.env.EXPO_OS !== "android") show(false);
    },
  };
  const show = (open: boolean) => {
    setOpen(open);
    onOpenChange?.(open);
  };
  const chooseAnother = () => {
    if (process.env.EXPO_OS === "android") DateTimePickerAndroid.open(picker);
    else show(true);
  };
  const choose = (day: string | null) => {
    save(day);
    if (isOpen) show(false);
  };

  const press = () => {
    if (isOpen) return show(false);
    const days = offered ?? [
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
    <View style={[styles.box, isOpen && styles.open, asLine && styles.atStart]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={about && `${label}, ${about}`}
        accessibilityState={{ expanded: isOpen, disabled }}
        disabled={disabled}
        onPress={press}
        style={({ pressed }) => [
          !asLine && [styles.chip, { borderColor: colors.control }],
          (pressed || disabled) && styles.pressed,
        ]}
      >
        {asLine ? (
          <FactLine symbol="calendar" text={label} opens />
        ) : (
          <Text style={[styles.label, { color: colors.ink }]}>{label}</Text>
        )}
      </Pressable>
      {isOpen && (
        <DateTimePicker
          {...picker}
          display="inline"
          locale={i18n.resolvedLanguage}
          themeVariant={given ? "dark" : undefined}
          accentColor={calendarTint(given !== undefined || isDark)}
          style={styles.calendar}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignSelf: "stretch", alignItems: "center", gap: 8 },
  open: { width: "100%" },
  atStart: { alignItems: "flex-start" },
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
  // Only as wide as the calendar is, and so in the middle.
  calendar: { alignSelf: "center" },
});
