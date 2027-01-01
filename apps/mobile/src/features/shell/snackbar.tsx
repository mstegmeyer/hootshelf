import {
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  useEffect,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import {
  AccessibilityInfo,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import {
  useSafeAreaFrame,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { FullWindowOverlay } from "react-native-screens";
import { corners } from "../../theme.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useKeyboardTop } from "./keyboard-top.ts";
import { largeTextScale, readableWidth } from "./layout.ts";
import { takeRoom } from "./message-room.ts";
import { Ring } from "./ring.tsx";
import { useScreenReader } from "./screen-reader.ts";
import { snackBottom, snackGap } from "./snack-place.ts";
import { snackMs } from "./snack-time.ts";
import { PlatformSymbol } from "./symbol.tsx";
import { afterActive, whenActive } from "./while-active.ts";

export type Snack = {
  message: string;
  /** A button beside the message, such as Undo; pressing it closes the snackbar. */
  action?: { label: string; onPress: () => void };
  /**
   * How long the action is on offer, which a ring in its button shows; an
   * error stays longer if it takes longer to read.
   */
  undoMs?: number;
  /** What is left of that, if it also runs while the app is not in front. */
  undoMsLeft?(): number;
  /** Something failed. */
  tone?: "error";
};

const sheetGap = 16;
/** With "Save", which has to stay free. */
const titleBarHeight = 64;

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

type Shown = { snack: Snack; id: number; closed: boolean };

const closing = (id: number) => (messages: Shown[]) =>
  messages.map((message) =>
    message.id === id ? { ...message, closed: true } : message,
  );

let present: ((snack: Snack) => () => void) | undefined;

/**
 * Shows a short message above the tab bar and the mini player, or above the
 * keyboard, in place of the one shown before, as long as its undo is on offer or for six seconds,
 * longer when it says more; only the time counts in which the app is in front.
 * While a screen reader is on it stays until dismissed. Returns a function
 * that closes this message earlier, and does nothing once it is gone.
 */
export function showSnackbar(snack: Snack): () => void {
  return present?.(snack) ?? (() => {});
}

/**
 * iOS presents sheets, the reader and the scanner over the app's root view,
 * where a message would be behind them. Each message has one of its own: it is
 * laid over what is open when it is mounted, not over what opens later.
 */
function OverSheets({ children }: { children: ReactNode }) {
  if (process.env.EXPO_OS !== "ios") return children;
  return (
    // As a modal it would keep VoiceOver from everything below.
    <FullWindowOverlay unstable_accessibilityContainerViewIsModal={false}>
      {children}
    </FullWindowOverlay>
  );
}

/**
 * Where `showSnackbar` draws: mounted once, after the app's outer stack, so that
 * the pages pushed over the tabs do not hide it. `bottom` is how far from the
 * window's bottom the tab bars reach.
 */
export function SnackbarHost({ bottom }: { bottom: number }) {
  // The last one is shown, those before it and closed ones are on their way out.
  const [messages, setMessages] = useState<Shown[]>([]);
  const screenReader = useScreenReader();

  useEffect(() => {
    let id = 0;
    present = (snack) => {
      id += 1;
      const message = { snack, id, closed: false };
      setMessages((before) => [...before, message]);
      return () => setMessages(closing(message.id));
    };
    return () => {
      present = undefined;
    };
  }, []);

  return messages.map((message, index) => (
    <OverSheets key={message.id}>
      <Message
        id={message.id}
        snack={message.snack}
        leaves={message.closed || index < messages.length - 1}
        bars={bottom}
        screenReader={screenReader}
        setMessages={setMessages}
      />
    </OverSheets>
  ));
}

/**
 * The place of a message of this `height`, above the keyboard and the field
 * that is typed in.
 */
function usePlace(bars: number, height: number) {
  const insets = useSafeAreaInsets();
  const windowHeight = useSafeAreaFrame().height;
  const keyboard = useKeyboardTop();
  const [field, setField] = useState<{ y: number; height: number } | null>(
    null,
  );
  useEffect(() => {
    if (keyboard === 0) {
      setField(null);
      return;
    }
    const measure = () =>
      TextInput.State.currentlyFocusedInput()?.measureInWindow(
        (_x, y, _width, height) => setField({ y, height }),
      );
    measure();
    // Only then has the page moved the field out of the keyboard's way.
    const shown = Keyboard.addListener("keyboardDidShow", measure);
    return () => shown.remove();
  }, [keyboard]);

  const bottom = snackBottom({
    bars,
    keyboard,
    height,
    field,
    // iOS measures from the upper edge of a sheet, which ends a little below
    // the status bar.
    lowerBy: process.env.EXPO_OS === "ios" ? insets.top + sheetGap : 0,
    windowHeight,
    top: insets.top + titleBarHeight,
  });
  const moved = useAnimatedStyle(() => ({ bottom: withTiming(bottom) }));
  return [
    { left: Math.max(insets.left, 12), right: Math.max(insets.right, 12) },
    moved,
  ];
}

/**
 * One message, which closes by itself. It stays mounted while it fades, since
 * only then can it be told to take no more touches.
 */
function Message({
  id,
  snack,
  leaves,
  bars,
  screenReader,
  setMessages,
}: {
  id: number;
  snack: Snack;
  /** It was closed, or a newer message has come. */
  leaves: boolean;
  /** How far from the window's bottom the tab bars reach. */
  bars: number;
  screenReader: boolean;
  setMessages: Dispatch<SetStateAction<Shown[]>>;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("common");
  const close = () => setMessages(closing(id));
  const [height, setHeight] = useState(0);
  const place = usePlace(bars, height);
  // As if no keyboard were up, for which the pages make room themselves.
  useEffect(() => {
    if (!leaves && height > 0) return takeRoom(bars + snackGap + height);
  }, [leaves, bars, height]);
  // Large words need the whole width, so the buttons may go under them.
  const wrapped =
    useWindowDimensions().fontScale > largeTextScale && styles.wrapped;

  useEffect(
    () =>
      whenActive(() =>
        AccessibilityInfo.announceForAccessibility(snack.message),
      ),
    [snack],
  );

  // Less than at first after the app was away.
  const [msLeft, setMsLeft] = useState(() => snackMs(snack));
  useEffect(() => {
    if (leaves || screenReader) return;
    return afterActive(
      snackMs(snack),
      () => setMessages(closing(id)),
      (left) => setMsLeft(snack.undoMsLeft?.() ?? left),
    );
  }, [id, snack, leaves, screenReader, setMessages]);

  useEffect(() => {
    if (!leaves) return;
    // The fade runs on another thread and may begin after this timer.
    const timer = setTimeout(
      () => setMessages((before) => before.filter((one) => one.id !== id)),
      2 * leaving.duration,
    );
    return () => clearTimeout(timer);
  }, [id, leaves, setMessages]);

  const fading = useAnimatedStyle(() => ({
    opacity: withTiming(leaves ? 0 : 1, leaving),
    transform: [
      { translateY: withTiming(leaves ? 14 : 0, leaving) },
      { scale: withTiming(leaves ? 0.92 : 1, leaving) },
    ],
  }));

  const { action } = snack;
  const failed = snack.tone === "error";
  const color = failed ? colors.onAccent : colors.onInk;
  const actionColor = failed ? colors.onAccent : colors.accentTint;

  return (
    <Animated.View pointerEvents="box-none" style={[styles.place, place]}>
      <Animated.View
        entering={rise}
        pointerEvents="box-none"
        onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}
        style={styles.moving}
      >
        <Animated.View
          pointerEvents={leaves ? "none" : "auto"}
          style={[styles.snackbar, failed && styles.failed, wrapped, fading]}
        >
          <View style={styles.message}>
            {failed && (
              <PlatformSymbol
                name="exclamationmark.circle"
                size={20}
                color={color}
              />
            )}
            <Text style={[styles.text, { color }]}>{snack.message}</Text>
          </View>
          {(action || screenReader) && (
            <View style={[styles.buttons, wrapped]}>
              {action && (
                <SnackButton
                  label={action.label}
                  color={actionColor}
                  // While a screen reader is on the offer does not run out.
                  endsAfter={
                    screenReader || snack.undoMs === undefined
                      ? undefined
                      : msLeft
                  }
                  onPress={() => {
                    if (leaves) return;
                    close();
                    action.onPress();
                  }}
                />
              )}
              {screenReader && (
                <SnackButton
                  label={t("toast.close")}
                  color={actionColor}
                  onPress={close}
                />
              )}
            </View>
          )}
        </Animated.View>
      </Animated.View>
    </Animated.View>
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
        <Ring key={endsAfter} phase="undo" ms={endsAfter} color={color} />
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
      // Unlike `elevation`, this fades with the message on Android. 2e is 18 %.
      boxShadow: `0 2px 16px ${colors.shadow}2e`,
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
      flexShrink: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      minHeight: 44,
      paddingHorizontal: 12,
      borderRadius: corners.button,
    },
    pressed: { opacity: 0.6 },
    buttonLabel: { flexShrink: 1, fontSize: 15, fontWeight: "600" },
  }),
);
