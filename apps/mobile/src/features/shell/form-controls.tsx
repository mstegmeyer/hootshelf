import { actionTimes } from "@hootshelf/core";
import { type ReactNode, type Ref, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type HostInstance,
  Pressable,
  type StyleProp,
  StyleSheet,
  Text,
  TextInput,
  type TextInputInstance,
  type TextInputProps,
  type TextStyle,
  View,
  type ViewStyle,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  withSpring,
} from "react-native-reanimated";
import { corners } from "../../theme.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { createPressGuard } from "./press-guard.ts";
import { Ring } from "./ring.tsx";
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
        placeholderTextColor={colors.inkMuted}
        style={styles.input}
        editable={!disabled}
        {...input}
      />
      {hint && <Text style={styles.hint}>{hint}</Text>}
    </View>
  );
}

/** Of the wide buttons that a sheet or a form ends with. */
export const mainButtonHeight = 54;

/** How a button or a switch follows the finger. */
export const buttonSpring = { mass: 1, stiffness: 1400, damping: 67 };

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * A button that gives way under the finger. While `busy` or `resting` it stays
 * enabled and only ignores presses, so that a screen reader or a keyboard keeps
 * its place.
 */
export function SpringPressable({
  label,
  busy = false,
  resting = false,
  disabled = false,
  style,
  pressedStyle,
  onPress,
  children,
}: {
  /** What a screen reader says. */
  label: string;
  busy?: boolean;
  /** Takes no press for a moment although nothing is under way. */
  resting?: boolean;
  disabled?: boolean;
  style: StyleProp<ViewStyle>;
  pressedStyle: StyleProp<ViewStyle>;
  onPress: () => void;
  children: ReactNode;
}) {
  const still = useReducedMotion();
  const ignoresPress = busy || resting;
  const [pressed, setPressed] = useState(false);
  const [guard] = useState(createPressGuard);
  const pressedIn = useAnimatedStyle(() => ({
    transform: [
      { scale: withSpring(pressed && !still ? 0.97 : 1, buttonSpring) },
    ],
  }));
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || ignoresPress, busy }}
      // `false` would overwrite the state above, which knows more.
      disabled={(disabled && !ignoresPress) || undefined}
      // Asked only now, so that the press that starts the work is still seen.
      onPressIn={() => {
        setPressed(!ignoresPress);
        guard.fingerDown(ignoresPress);
      }}
      onPressOut={() => {
        setPressed(false);
        guard.fingerUp();
      }}
      onPress={
        ignoresPress ? undefined : () => guard.letsThrough() && onPress()
      }
      style={[style, pressed && pressedStyle, pressedIn]}
    >
      {children}
    </AnimatedPressable>
  );
}

/** Whether something has been under way long enough to say so. */
export function useTakesLong(busy: boolean) {
  const [long, setLong] = useState(false);
  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => setLong(true), actionTimes.spinner);
    return () => {
      clearTimeout(timer);
      setLong(false);
    };
  }, [busy]);
  // The timer's state ends one drawing after the work.
  return busy && long;
}

type FormButtonProps = {
  label: string;
  accessibilityLabel?: string;
  /** Before the label. */
  symbol?: SymbolName;
  busy?: boolean;
  disabled?: boolean;
  onPress: () => void;
};

/** While busy, the ring takes the symbol's place, or the label's without one. */
function FormButton({
  label,
  accessibilityLabel = label,
  symbol,
  busy = false,
  disabled = false,
  color,
  style,
  pressedStyle,
  labelStyle,
  onPress,
}: FormButtonProps & {
  color: string;
  style?: StyleProp<ViewStyle>;
  pressedStyle: StyleProp<ViewStyle>;
  labelStyle?: StyleProp<TextStyle>;
}) {
  const styles = useThemed(themedStyles);
  const ring = useTakesLong(busy) && <Ring phase="working" color={color} />;
  return (
    <SpringPressable
      label={accessibilityLabel}
      busy={busy}
      disabled={disabled}
      style={[
        styles.button,
        symbol !== undefined && styles.withSymbol,
        style,
        disabled && !busy && styles.buttonDisabled,
      ]}
      pressedStyle={pressedStyle}
      onPress={onPress}
    >
      {symbol &&
        (ring || <PlatformSymbol name={symbol} size={18} color={color} />)}
      <Text
        style={[
          styles.buttonLabel,
          labelStyle,
          ring && !symbol && styles.unseen,
        ]}
      >
        {label}
      </Text>
      {ring && !symbol && <View style={styles.overLabel}>{ring}</View>}
    </SpringPressable>
  );
}

export function PrimaryButton({
  danger = false,
  ...button
}: FormButtonProps & { danger?: boolean }) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  return (
    <FormButton
      {...button}
      color={colors.onAccent}
      style={danger && styles.danger}
      pressedStyle={danger ? styles.pressedDanger : styles.buttonPressed}
    />
  );
}

export function SecondaryButton(button: FormButtonProps) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  return (
    <FormButton
      {...button}
      color={colors.ink}
      style={styles.secondary}
      pressedStyle={styles.secondaryPressed}
      labelStyle={styles.secondaryLabel}
    />
  );
}

/**
 * A small button in a row or card, as the web's buttons at phone width. While
 * `busy` it stays enabled and only ignores presses, as `SpringPressable`.
 */
export function RowButton({
  ref,
  label,
  accessibilityLabel = label,
  primary = false,
  busy = false,
  pressableWhileBusy = false,
  disabled = false,
  icon,
  role = "button",
  onPress,
}: {
  ref?: Ref<HostInstance>;
  label: string;
  accessibilityLabel?: string;
  primary?: boolean;
  busy?: boolean;
  /** For one whose presses queue up: it shows its ring and takes the next. */
  pressableWhileBusy?: boolean;
  disabled?: boolean;
  /** A pictogram before the words. */
  icon?: ReactNode;
  /** "link" for one that opens a web page. */
  role?: "button" | "link";
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const showsRing = useTakesLong(busy);
  const held = busy && !pressableWhileBusy;
  return (
    <Pressable
      ref={ref}
      accessibilityRole={role}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: disabled || held, busy }}
      // `false` would overwrite the state above, which knows more.
      disabled={(disabled && !busy) || undefined}
      onPress={held ? undefined : onPress}
      style={({ pressed }) => [
        styles.rowButton,
        primary ? styles.rowPrimary : styles.secondary,
        pressed &&
          !held &&
          (primary ? styles.buttonPressed : styles.secondaryPressed),
        disabled && !busy && styles.buttonDisabled,
      ]}
    >
      {icon}
      <Text
        style={[
          styles.rowButtonLabel,
          primary && styles.rowPrimaryLabel,
          showsRing && styles.unseen,
        ]}
      >
        {label}
      </Text>
      {showsRing && (
        <View style={styles.overLabel}>
          <Ring
            phase="working"
            color={primary ? colors.onAccent : colors.ink}
          />
        </View>
      )}
    </Pressable>
  );
}

/** A button that is only its words in the accent colour. */
export function TextButton({
  ref,
  label,
  accessibilityLabel = label,
  disabled = false,
  danger = false,
  color,
  onPress,
}: {
  ref?: Ref<HostInstance>;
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
      ref={ref}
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
      // Grows with large text, which a fixed height would cut off.
      minHeight: 48,
      paddingVertical: 8,
      paddingHorizontal: 14,
      borderWidth: 1,
      borderColor: colors.control,
      borderRadius: corners.control,
      backgroundColor: colors.surface,
      fontSize: 16,
      color: colors.ink,
    },
    hint: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
    button: {
      minHeight: mainButtonHeight,
      paddingVertical: 6,
      paddingHorizontal: 12,
      marginTop: 4,
      borderRadius: corners.button,
      backgroundColor: colors.accent,
      alignItems: "center",
      justifyContent: "center",
    },
    buttonPressed: { backgroundColor: colors.accentHover },
    danger: { backgroundColor: colors.danger },
    pressedDanger: { opacity: 0.85 },
    buttonDisabled: { opacity: 0.6 },
    buttonLabel: {
      flexShrink: 1,
      textAlign: "center",
      fontSize: 16,
      fontWeight: "600",
      color: colors.onAccent,
    },
    secondary: {
      borderWidth: 1,
      borderColor: colors.control,
      backgroundColor: colors.surface,
    },
    withSymbol: { flexDirection: "row", gap: 8 },
    unseen: { opacity: 0 },
    overLabel: {
      ...StyleSheet.absoluteFill,
      alignItems: "center",
      justifyContent: "center",
    },
    secondaryPressed: { backgroundColor: colors.ground },
    secondaryLabel: { fontWeight: "500", color: colors.ink },
    rowButton: {
      minHeight: 44,
      paddingVertical: 6,
      paddingHorizontal: 14,
      borderRadius: corners.button,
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
