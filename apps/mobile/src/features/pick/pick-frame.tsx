import { router } from "expo-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  ScrollView,
  StyleSheet,
  Text,
  type TextInputProps,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { themed, useThemed } from "../../use-colors.ts";
import { TextButton } from "../shell/form-controls.tsx";
import { useKeyboardTop } from "../shell/keyboard-top.ts";
import { readableColumn, sheetMargin } from "../shell/layout.ts";
import { SearchField } from "../shell/search-field.tsx";
import { useSheetSides } from "../shell/side-space.tsx";
import { titleFont } from "../shell/title-font.ts";

/**
 * A picker's sheet: title, search and list, with a footer that stays above
 * the keyboard.
 */
export function PickFrame({
  title,
  subtitle,
  findLabel,
  onSearch,
  onSubmit,
  typing = false,
  autoCapitalize,
  footer,
  children,
}: {
  title: string;
  subtitle?: string;
  findLabel: string;
  onSearch: (search: string) => void;
  /** Return on the keyboard, which also hides it. */
  onSubmit?: () => void;
  /** Whether it opens ready to type. */
  typing?: boolean;
  autoCapitalize?: TextInputProps["autoCapitalize"];
  footer?: ReactNode;
  children: ReactNode;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("common");
  const insets = useSafeAreaInsets();
  const sides = useSheetSides(sheetMargin);
  const paddingBottom = Math.max(useKeyboardTop(), insets.bottom);

  return (
    <View collapsable={false} style={[styles.sheet, sides, { paddingBottom }]}>
      <View style={styles.header}>
        <View style={styles.heading}>
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          {subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
        </View>
        <TextButton label={t("form.cancel")} onPress={() => router.back()} />
      </View>
      <SearchField
        label={findLabel}
        onChangeText={onSearch}
        onSubmitEditing={onSubmit}
        autoFocus={typing}
        autoCapitalize={autoCapitalize}
      />
      <ScrollView
        style={styles.list}
        contentContainerStyle={styles.rows}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        nestedScrollEnabled
      >
        {children}
      </ScrollView>
      {footer && <View style={styles.footer}>{footer}</View>}
    </View>
  );
}

export function GroupTitle({ children }: { children: string }) {
  const styles = useThemed(themedStyles);
  return (
    <Text style={styles.group} accessibilityRole="header">
      {children}
    </Text>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    sheet: {
      ...readableColumn,
      flex: 1,
      paddingTop: 16,
      paddingHorizontal: 20,
      gap: 8,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    heading: { flexShrink: 1 },
    title: {
      ...titleFont,
      fontSize: 24,
      lineHeight: 30,
      color: colors.ink,
    },
    subtitle: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    list: { flex: 1 },
    rows: { paddingBottom: 8 },
    group: {
      paddingTop: 14,
      paddingBottom: 6,
      fontSize: 13,
      lineHeight: 18,
      fontWeight: "600",
      color: colors.inkMuted,
    },
    footer: {
      paddingBottom: 4,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
  }),
);
