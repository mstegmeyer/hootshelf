import { actionTimes } from "@hootshelf/core";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, { withSpring, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { largeTextScale, readableWidth } from "./layout.ts";
import { Ring } from "./ring.tsx";
import { PlatformSymbol } from "./symbol.tsx";

export type Snack = {
  message: string;
  /** A button beside the message, such as Undo; pressing it closes the snackbar. */
  action?: { label: string; onPress: () => void };
  /** How long the action is on offer, which a ring in its button shows. */
  undoMs?: number;
  /** Something failed. */
  tone?: "error";
};

const rising = { mass: 1, stiffness: 700, damping: 48 };
const leaving = { duration: 160 };

const rise = () => {
  "worklet";
  return {
    initialValues: {
      opacity: 0,
      transform: [{ translateY: 34 }, { scale: 0.86 }],
    },
    animations: {
      opacity: withSpring(1, rising),
      transform: [
        { translateY: withSpring(0, rising) },
        { scale: withSpring(1, rising) },
      ],
    },
  };
};

const leave = () => {
  "worklet";
  return {
    initialValues: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] },
    animations: {
      opacity: withTiming(0, leaving),
      transform: [
        { translateY: withTiming(14, leaving) },
        { scale: withTiming(0.92, leaving) },
      ],
    },
  };
};

let present: ((snack: Snack) => void) | undefined;

/**
 * Shows a short message above the tab bar and the mini player, in place of
 * the one shown before, as long as its undo is on offer or for six seconds;
 * while a screen reader is on it stays until dismissed.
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
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("common");
  const [shown, setShown] = useState<Snack & { id: number }>();
  const screenReader = useScreenReader();
  const insets = useSafeAreaInsets();
  // Large words need the whole width, so the buttons may go under them.
  const wrapped =
    useWindowDimensions().fontScale > largeTextScale && styles.wrapped;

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
    const timer = setTimeout(
      () => setShown(undefined),
      shown.undoMs ?? actionTimes.undo,
    );
    return () => clearTimeout(timer);
  }, [shown, screenReader]);

  const action = shown?.action;
  const failed = shown?.tone === "error";
  const color = failed ? colors.onAccent : colors.onInk;
  const actionColor = failed ? colors.onAccent : colors.accentTintLight;

  return (
    <View
      // A message on its way out must not take a touch meant for the page.
      pointerEvents={shown ? "box-none" : "none"}
      // Otherwise the platform makes this view only once nothing is shown, too
      // late to hold the message that leaves.
      collapsable={false}
      style={[
        styles.place,
        {
          bottom: bottom + 8,
          left: Math.max(insets.left, 12),
          right: Math.max(insets.right, 12),
        },
      ]}
    >
      {shown && (
        <Animated.View
          key={shown.id}
          entering={rise}
          exiting={leave}
          pointerEvents="box-none"
          style={styles.moving}
        >
          <View style={[styles.snackbar, failed && styles.failed, wrapped]}>
            <View style={styles.message}>
              {failed && (
                <PlatformSymbol
                  name="exclamationmark.circle"
                  size={20}
                  color={color}
                />
              )}
              <Text style={[styles.text, { color }]}>{shown.message}</Text>
            </View>
            {(action || screenReader) && (
              <View style={[styles.buttons, wrapped]}>
                {action && (
                  <SnackButton
                    label={action.label}
                    color={actionColor}
                    // While a screen reader is on the offer does not run out.
                    endsAfter={screenReader ? undefined : shown.undoMs}
                    onPress={() => {
                      setShown(undefined);
                      action.onPress();
                    }}
                  />
                )}
                {screenReader && (
                  <SnackButton
                    label={t("toast.close")}
                    color={actionColor}
                    onPress={() => setShown(undefined)}
                  />
                )}
              </View>
            )}
          </View>
        </Animated.View>
      )}
    </View>
  );
}

function SnackButton({
  label,
  color,
  endsAfter,
  onPress,
}: {
  label: string;
  color: string;
  /** A ring before the label runs out in this time. */
  endsAfter?: number;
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
      {endsAfter !== undefined && (
        <Ring phase="undo" ms={endsAfter} color={color} />
      )}
      <Text style={[styles.buttonLabel, { color }]}>{label}</Text>
    </Pressable>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    place: { position: "absolute", top: 0 },
    moving: {
      position: "absolute",
      bottom: 0,
      left: 0,
      right: 0,
      alignItems: "center",
    },
    snackbar: {
      flexDirection: "row",
      alignItems: "center",
      columnGap: 12,
      maxWidth: readableWidth,
      minHeight: 54,
      paddingHorizontal: 18,
      paddingVertical: 5,
      borderRadius: 27,
      backgroundColor: colors.ink,
      shadowColor: colors.shadow,
      shadowOpacity: 0.18,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 2 },
      elevation: 4,
    },
    failed: { backgroundColor: colors.danger },
    wrapped: { flexWrap: "wrap" },
    message: {
      flexShrink: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingVertical: 6,
    },
    text: { flexShrink: 1, fontSize: 15, lineHeight: 20 },
    buttons: {
      flexDirection: "row",
      justifyContent: "flex-end",
      marginLeft: "auto",
      marginRight: -10,
    },
    button: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      minHeight: 44,
      paddingHorizontal: 12,
      borderRadius: 22,
    },
    pressed: { opacity: 0.6 },
    buttonLabel: { fontSize: 15, fontWeight: "600" },
  }),
);
