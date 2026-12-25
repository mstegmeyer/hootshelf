import type { ReactNode, Ref } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputInstance,
  type TextInputProps,
  View,
} from "react-native";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { PlatformSymbol, type SymbolName } from "./symbol.tsx";

export function Field({
  label,
  hint,
  required = false,
  disabled = false,
  ref,
  ink,
  ...input
}: TextInputProps & {
  /** The label's colour over a ground that is not the app's. */
  ink?: string;
  label: string;
  hint?: string;
  required?: boolean;
  disabled?: boolean;
  ref?: Ref<TextInputInstance>;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("common");
  const requiredText = t("form.required");
  return (
    <View style={[styles.field, disabled && styles.disabled]}>
      <Text style={[styles.label, ink !== undefined && { color: ink }]}>
        {label}
        {required && (
          <Text style={styles.requiredMark}>{` ${requiredText}`}</Text>
        )}
      </Text>
      <TextInput
        ref={ref}
        accessibilityLabel={required ? `${label}, ${requiredText}` : label}
        placeholderTextColor={colors.control}
        style={styles.input}
        editable={!disabled}
        {...input}
      />
      {hint && <Text style={styles.hint}>{hint}</Text>}
    </View>
  );
}

export function PrimaryButton({
  label,
  accessibilityLabel = label,
  symbol,
  busy = false,
  disabled = false,
  danger = false,
  onPress,
}: {
  label: string;
  accessibilityLabel?: string;
  /** Before the label. */
  symbol?: SymbolName;
  busy?: boolean;
  disabled?: boolean;
  danger?: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        symbol !== undefined && styles.withSymbol,
        danger && styles.danger,
        pressed && (danger ? styles.pressedDanger : styles.buttonPressed),
        disabled && styles.buttonDisabled,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={colors.onAccent} />
      ) : (
        <>
          {symbol && (
            <PlatformSymbol name={symbol} size={18} color={colors.onAccent} />
          )}
          <Text style={styles.buttonLabel}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

export function SecondaryButton({
  label,
  accessibilityLabel = label,
  disabled = false,
  symbol,
  onPress,
}: {
  label: string;
  accessibilityLabel?: string;
  /** Before the label. */
  symbol?: SymbolName;
  disabled?: boolean;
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
        styles.button,
        styles.secondary,
        symbol !== undefined && styles.withSymbol,
        pressed && styles.secondaryPressed,
        disabled && styles.buttonDisabled,
      ]}
    >
      {symbol && <PlatformSymbol name={symbol} size={18} />}
      <Text style={[styles.buttonLabel, styles.secondaryLabel]}>{label}</Text>
    </Pressable>
  );
}

/** A small button in a row or card, as the web's buttons at phone width. */
export function RowButton({
  label,
  accessibilityLabel = label,
  primary = false,
  disabled = false,
  icon,
  role = "button",
  onPress,
}: {
  label: string;
  accessibilityLabel?: string;
  primary?: boolean;
  disabled?: boolean;
  /** A pictogram before the words. */
  icon?: ReactNode;
  /** "link" for one that opens a web page. */
  role?: "button" | "link";
  onPress: () => void;
}) {
  const styles = useThemed(themedStyles);
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.rowButton,
        primary ? styles.rowPrimary : styles.secondary,
        pressed && (primary ? styles.buttonPressed : styles.secondaryPressed),
        disabled && styles.buttonDisabled,
      ]}
    >
      {icon}
      <Text style={[styles.rowButtonLabel, primary && styles.rowPrimaryLabel]}>
        {label}
      </Text>
    </Pressable>
  );
}

/** A button that is only its words in the accent colour. */
export function TextButton({
  label,
  accessibilityLabel = label,
  disabled = false,
  danger = false,
  color,
  onPress,
}: {
  label: string;
  accessibilityLabel?: string;
  disabled?: boolean;
  danger?: boolean;
  /** Where the app's own colours do not fit the ground, as over an open book. */
  color?: string;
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
      style={({ pressed }) => [styles.textButton, pressed && styles.pressed]}
    >
      <Text
        style={[
          styles.textButtonLabel,
          danger && styles.dangerLabel,
          disabled && styles.textButtonDisabled,
          color !== undefined && { color },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    field: { gap: 6 },
    disabled: { opacity: 0.5 },
    label: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: "600",
      color: colors.ink,
    },
    requiredMark: { fontWeight: "400", color: colors.inkMuted },
    input: {
      height: 48,
      paddingHorizontal: 14,
      borderWidth: 1,
      borderColor: colors.control,
      borderRadius: 10,
      backgroundColor: colors.surface,
      fontSize: 16,
      color: colors.ink,
    },
    hint: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
    button: {
      height: 50,
      marginTop: 4,
      borderRadius: 12,
      backgroundColor: colors.accent,
      alignItems: "center",
      justifyContent: "center",
    },
    buttonPressed: { backgroundColor: colors.accentHover },
    danger: { backgroundColor: colors.danger },
    pressedDanger: { opacity: 0.85 },
    buttonDisabled: { opacity: 0.6 },
    buttonLabel: { fontSize: 16, fontWeight: "600", color: colors.onAccent },
    secondary: {
      borderWidth: 1,
      borderColor: colors.control,
      backgroundColor: colors.surface,
    },
    withSymbol: { flexDirection: "row", gap: 8 },
    secondaryPressed: { backgroundColor: colors.ground },
    secondaryLabel: { fontWeight: "500", color: colors.ink },
    rowButton: {
      minHeight: 44,
      paddingVertical: 6,
      paddingHorizontal: 14,
      borderRadius: 10,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
    },
    rowPrimary: { backgroundColor: colors.accent },
    rowButtonLabel: {
      flexShrink: 1,
      textAlign: "center",
      fontSize: 15,
      fontWeight: "500",
      color: colors.ink,
    },
    rowPrimaryLabel: { fontWeight: "600", color: colors.onAccent },
    textButton: {
      minHeight: 44,
      alignItems: "center",
      justifyContent: "center",
    },
    pressed: { opacity: 0.5 },
    textButtonLabel: { fontSize: 15, fontWeight: "600", color: colors.accent },
    dangerLabel: { color: colors.danger },
    textButtonDisabled: { color: colors.control },
  }),
);
