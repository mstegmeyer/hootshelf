import DateTimePicker from "@react-native-community/datetimepicker";
import { type ReactNode, useEffect, useRef } from "react";
import {
  Keyboard,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { fromIsoDate, toIsoDate } from "../../format.ts";
import { colors, fonts } from "../../theme.ts";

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
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer: ReactNode;
}) {
  const scroll = useRef<ScrollViewInstance>(null);
  const keyboardUp = useRef(false);
  // iOS raises the sheet with the keyboard only as far as the top of the
  // screen; a taller sheet keeps its bottom behind the keyboard. Scrolled to
  // the end, also when a message or the progress bar appears, the buttons
  // show above it, with the fields above them.
  const showButtons = () => {
    if (keyboardUp.current) scroll.current?.scrollToEnd();
  };
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", () => {
      keyboardUp.current = true;
      scroll.current?.scrollToEnd();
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
      contentContainerStyle={styles.content}
      onContentSizeChange={showButtons}
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
    >
      <View style={styles.heading}>
        <Text style={styles.title} accessibilityRole="header">
          {title}
        </Text>
        {subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
      </View>
      {children}
      <View style={styles.footer}>{footer}</View>
    </ScrollView>
  );
}

/** Why the phone refused a change, shown next to what made it. */
export function RefusalText({ message }: { message: string | null }) {
  if (message === null) return null;
  return (
    <Text style={styles.error} accessibilityRole="alert">
      {message}
    </Text>
  );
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
  return (
    <View style={[styles.date, disabled && styles.disabled]}>
      <Text style={styles.dateLabel}>{label}</Text>
      <DateTimePicker
        accessibilityLabel={label}
        mode="date"
        display="compact"
        value={fromIsoDate(value)}
        minimumDate={minimumDate ? fromIsoDate(minimumDate) : undefined}
        maximumDate={maximumDate ? fromIsoDate(maximumDate) : undefined}
        disabled={disabled}
        accentColor={colors.accent}
        onValueChange={(_, date) => onChange(toIsoDate(date))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0 },
  content: {
    paddingTop: 28,
    paddingHorizontal: 20,
    paddingBottom: 16,
    gap: 18,
  },
  footer: { gap: 8 },
  heading: { gap: 4 },
  title: {
    fontFamily: fonts.title,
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
    backgroundColor: colors.sidebar,
  },
  disabled: { opacity: 0.5 },
  dateLabel: {
    flexShrink: 1,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "600",
    color: colors.ink,
  },
});
