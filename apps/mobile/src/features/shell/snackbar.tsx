import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { themed, useThemed } from "../../use-colors.ts";
import { readableColumn } from "./layout.ts";

export type Snack = {
  message: string;
  /** A button beside the message, such as Undo; pressing it closes the snackbar. */
  action?: { label: string; onPress: () => void };
};

/** How long a snackbar stays while no screen reader is on. */
const shownMs = 6_000;

let present: ((snack: Snack) => void) | undefined;

/**
 * Shows a short message above the tab bar and the mini player, in place of
 * the one shown before, for six seconds; while a screen reader is on it stays
 * until dismissed.
 */
export function showSnackbar(snack: Snack) {
  present?.(snack);
}

export function useScreenReader() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isScreenReaderEnabled().then((enabled) => {
      if (live) setOn(enabled);
    });
    const subscription = AccessibilityInfo.addEventListener(
      "screenReaderChanged",
      setOn,
    );
    return () => {
      live = false;
      subscription.remove();
    };
  }, []);
  return on;
}

/**
 * Where `showSnackbar` draws: mounted once, in the tabs' layout, which passes
 * `bottom`, how far from the window's bottom the tab bars reach.
 */
export function SnackbarHost({ bottom }: { bottom: number }) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("common");
  const [shown, setShown] = useState<Snack & { id: number }>();
  const screenReader = useScreenReader();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    let id = 0;
    present = (snack) => {
      id += 1;
      setShown({ ...snack, id });
    };
    return () => {
      present = undefined;
    };
  }, []);

  useEffect(() => {
    if (shown) AccessibilityInfo.announceForAccessibility(shown.message);
  }, [shown]);

  useEffect(() => {
    if (!shown || screenReader) return;
    const timer = setTimeout(() => setShown(undefined), shownMs);
    return () => clearTimeout(timer);
  }, [shown, screenReader]);

  if (!shown) return null;
  const { action } = shown;

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.place,
        {
          bottom: bottom + 8,
          left: Math.max(insets.left, 12),
          right: Math.max(insets.right, 12),
        },
      ]}
    >
      <View style={[styles.snackbar, readableColumn]}>
        <Text style={styles.message}>{shown.message}</Text>
        {action && (
          <SnackButton
            label={action.label}
            onPress={() => {
              setShown(undefined);
              action.onPress();
            }}
          />
        )}
        {screenReader && (
          <SnackButton
            label={t("toast.close")}
            onPress={() => setShown(undefined)}
          />
        )}
      </View>
    </View>
  );
}

function SnackButton({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  const styles = useThemed(themedStyles);
  return (
    <Pressable
      accessibilityRole="button"
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <Text style={styles.buttonLabel}>{label}</Text>
    </Pressable>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    place: { position: "absolute" },
    snackbar: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      minHeight: 48,
      paddingLeft: 16,
      paddingRight: 6,
      paddingVertical: 6,
      borderRadius: 10,
      backgroundColor: colors.ink,
      shadowColor: colors.shadow,
      shadowOpacity: 0.18,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 2 },
      elevation: 4,
    },
    message: {
      flex: 1,
      paddingVertical: 6,
      fontSize: 15,
      lineHeight: 20,
      color: colors.onInk,
    },
    button: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 6 },
    pressed: { opacity: 0.6 },
    buttonLabel: {
      fontSize: 15,
      fontWeight: "600",
      color: colors.accentTintLight,
    },
  }),
);
