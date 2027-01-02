import { fromIsoDate, toIsoDate } from "@hootshelf/core";
import DateTimePicker, {
  DateTimePickerAndroid,
} from "@react-native-community/datetimepicker";
import { type ReactNode, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  Keyboard,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFormat } from "../../format.ts";
import { calendarTint, corners } from "../../theme.ts";
import { themed, useIsDark, useThemed } from "../../use-colors.ts";
import { AlertText } from "./announce.tsx";
import { readableColumn, sheetMargin } from "./layout.ts";
import { useSheetSides } from "./side-space.tsx";
import { titleFont } from "./title-font.ts";

/**
 * The room a sheet or page leaves for the system's bar below it. iOS keeps them
 * above its home indicator by itself, while Android draws its navigation bar
 * over them. A list that fills a sheet gets no room on iOS either, and takes
 * the safe area's.
 */
export function useSheetBottom() {
  const { bottom } = useSafeAreaInsets();
  return process.env.EXPO_OS === "android" ? bottom : 0;
}

/**
 * The content of a sheet that changes something, as the AppProgress and
 * AppLend boards lay it out under the system's grabber, with `footer` (the
 * buttons) at the bottom.
 */
export function SheetContent({
  title,
  subtitle,
  children,
  footer,
  ink,
  lead,
  inSight,
}: {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  footer: ReactNode;
  /** The title's colour over a ground that is not the app's, as the reader's. */
  ink?: string;
  /** What stands before the title, such as the book's cover. */
  lead?: ReactNode;
  /**
   * While it holds a place in the content, that of the focused field, the sheet
   * keeps it in sight rather than the buttons.
   */
  inSight?: { readonly current: number | null };
}) {
  const styles = useThemed(themedStyles);
  const bottom = useSheetBottom();
  const sides = useSheetSides(sheetMargin);
  const scroll = useRef<ScrollViewInstance>(null);
  const keyboardUp = useRef(false);
  // iOS raises the sheet with the keyboard only as far as the top of the
  // screen; a taller sheet keeps its bottom behind the keyboard. Scrolled to
  // the end, also when a message or the progress bar appears, the buttons
  // show above it, with the fields above them.
  const show = () => {
    const y = inSight?.current ?? null;
    if (y === null) scroll.current?.scrollToEnd();
    else scroll.current?.scrollTo({ y: y - sheetMargin });
  };
  const latestShow = useRef(show);
  latestShow.current = show;
  const showButtons = () => {
    if (keyboardUp.current) show();
  };
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", () => {
      keyboardUp.current = true;
      latestShow.current();
    });
    const hidden = Keyboard.addListener("keyboardDidHide", () => {
      keyboardUp.current = false;
    });
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);

  return (
    <ScrollView
      ref={scroll}
      style={styles.scroll}
      contentContainerStyle={[
        styles.content,
        sides,
        { paddingBottom: bottom + 16 },
      ]}
      onContentSizeChange={showButtons}
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
    >
      <View style={lead !== undefined && styles.led}>
        {lead}
        <View style={[styles.heading, lead !== undefined && styles.besideLead]}>
          <Text
            style={[styles.title, ink !== undefined && { color: ink }]}
            accessibilityRole="header"
          >
            {title}
          </Text>
          {subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
        </View>
      </View>
      {children}
      <View style={styles.footer}>{footer}</View>
    </ScrollView>
  );
}

/** Why the phone refused a change, shown next to what made it. */
export function RefusalText({ message }: { message: string | null }) {
  const styles = useThemed(themedStyles);
  if (message === null) return null;
  return <AlertText style={styles.error}>{message}</AlertText>;
}

/** A `YYYY-MM-DD` day chosen with the system's date picker. */
export function DateField({
  label,
  value,
  onChange,
  minimumDate,
  maximumDate,
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  minimumDate?: string;
  maximumDate?: string;
  disabled?: boolean;
}) {
  const isDark = useIsDark();
  const styles = useThemed(themedStyles);
  const format = useFormat();
  const { i18n } = useTranslation();
  const minimum = minimumDate ? fromIsoDate(minimumDate) : undefined;
  const maximum = maximumDate ? fromIsoDate(maximumDate) : undefined;
  const choose = (date: Date) => onChange(toIsoDate(date));

  return (
    <View style={[styles.date, disabled && styles.disabled]}>
      <Text style={styles.dateLabel}>{label}</Text>
      {process.env.EXPO_OS === "android" ? (
        // Android's picker is a dialog that opens on request, not a control.
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityValue={{ text: format.day(value) }}
          disabled={disabled}
          onPress={() =>
            DateTimePickerAndroid.open({
              mode: "date",
              value: fromIsoDate(value),
              minimumDate: minimum,
              maximumDate: maximum,
              onValueChange: (_, date) => choose(date),
            })
          }
          style={styles.dateButton}
        >
          <Text style={styles.dateValue}>{format.day(value)}</Text>
        </Pressable>
      ) : (
        <DateTimePicker
          accessibilityLabel={label}
          mode="date"
          display="compact"
          locale={i18n.resolvedLanguage}
          value={fromIsoDate(value)}
          minimumDate={minimum}
          maximumDate={maximum}
          disabled={disabled}
          accentColor={calendarTint(isDark)}
          onValueChange={(_, date) => choose(date)}
        />
      )}
    </View>
  );
}

/**
 * A day that may be left out: `noneLabel` until one is chosen, which starts
 * from today (or `minimumDate`, if later); `clearLabel` takes it away again.
 * `note` stands below a chosen day.
 */
export function OptionalDateField({
  label,
  value,
  onChange,
  minimumDate,
  noneLabel,
  clearLabel,
  note,
}: {
  label: string;
  value: string | null;
  onChange: (value: string | null) => void;
  minimumDate?: string;
  noneLabel: string;
  clearLabel: string;
  note?: ReactNode;
}) {
  const styles = useThemed(themedStyles);
  if (value !== null) {
    return (
      <View style={styles.optional}>
        <DateField
          label={label}
          value={value}
          onChange={onChange}
          minimumDate={minimumDate}
        />
        <View style={styles.belowDate}>
          <View style={styles.note}>{note}</View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${clearLabel}, ${label}`}
            onPress={() => onChange(null)}
            style={styles.clear}
          >
            <Text style={styles.clearText}>{clearLabel}</Text>
          </Pressable>
        </View>
      </View>
    );
  }
  const today = toIsoDate(new Date());
  const start = minimumDate && minimumDate > today ? minimumDate : today;
  return (
    <View style={styles.date}>
      <Text style={styles.dateLabel}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityValue={{ text: noneLabel }}
        onPress={() => {
          if (process.env.EXPO_OS === "android") {
            DateTimePickerAndroid.open({
              mode: "date",
              value: fromIsoDate(start),
              minimumDate: minimumDate ? fromIsoDate(minimumDate) : undefined,
              onValueChange: (_, date) => onChange(toIsoDate(date)),
            });
          } else {
            onChange(start);
          }
        }}
        style={styles.dateButton}
      >
        <Text style={styles.dateValue}>{noneLabel}</Text>
      </Pressable>
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    scroll: { flexGrow: 0 },
    content: {
      ...readableColumn,
      paddingTop: 28,
      paddingHorizontal: 20,
      gap: 18,
    },
    footer: { gap: 8 },
    heading: { gap: 4 },
    // What leaves the lead, as a cover that flies off, passes over what follows.
    led: { flexDirection: "row", alignItems: "center", gap: 14, zIndex: 1 },
    besideLead: { flex: 1 },
    title: {
      ...titleFont,
      fontSize: 24,
      lineHeight: 30,
      color: colors.ink,
    },
    subtitle: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    error: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "500",
      color: colors.danger,
    },
    date: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      minHeight: 56,
      paddingHorizontal: 14,
      borderRadius: 12,
      backgroundColor: colors.raised,
    },
    disabled: { opacity: 0.5 },
    dateButton: {
      minHeight: 40,
      justifyContent: "center",
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: corners.button,
      backgroundColor: colors.border,
    },
    dateValue: { fontSize: 15, lineHeight: 20, color: colors.ink },
    optional: { gap: 4 },
    belowDate: { flexDirection: "row", gap: 12 },
    note: { flex: 1 },
    clear: {
      minHeight: 44,
      justifyContent: "center",
      paddingHorizontal: 4,
    },
    clearText: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.accent,
    },
    dateLabel: {
      flexShrink: 1,
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
  }),
);
