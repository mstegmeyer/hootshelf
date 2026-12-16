import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { themed, useThemed } from "../../use-colors.ts";
import { type MenuAction, showActionMenu } from "./action-menu";
import { Chevron } from "./chevron.tsx";

type Choice<T> = { value: T; label: string };

/**
 * One of several choices, as the scan board's "Shelve in" row: the label
 * over the chosen value; tapping it lists the choices in the system's action
 * sheet.
 */
export function ChoiceRow<T>({
  label,
  value,
  choices,
  onChange,
  extraActions,
  menuMessage,
}: {
  label: string;
  value: T;
  choices: Choice<T>[];
  onChange: (value: T) => void;
  /** Extra actions shown after the choices, such as creating a new entry. */
  extraActions?: MenuAction[];
  /** Shown in the menu header when an action is disabled. */
  menuMessage?: string;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("common");
  const chosen = choices.find((choice) => choice.value === value);
  const open = () =>
    showActionMenu({
      title: label,
      message: menuMessage,
      actions: [
        ...choices.map((choice) => ({
          label: choice.label,
          onPress: () => onChange(choice.value),
        })),
        ...(extraActions ?? []),
      ],
      cancel: t("form.cancel"),
    });

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityValue={{ text: chosen?.label }}
      onPress={open}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.text}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.value} numberOfLines={1}>
          {chosen?.label}
        </Text>
      </View>
      <Chevron direction="right" />
    </Pressable>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 56,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 12,
      backgroundColor: colors.sidebar,
    },
    pressed: { backgroundColor: colors.border },
    text: { flex: 1 },
    label: { fontSize: 12, lineHeight: 16, color: colors.inkMuted },
    value: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
  }),
);
