import { useNavigation } from "expo-router";
import {
  type ReactNode,
  type Ref,
  type RefObject,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useTranslation } from "react-i18next";
import {
  AccessibilityInfo,
  type HostInstance,
  type StyleProp,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { closingMs, type HeldKey, heldDeletions } from "../sync/held.ts";
import { RowButton } from "./form-controls.tsx";
import { ordinaryTextScale } from "./layout.ts";
import { Ring } from "./ring.tsx";

type HeldRowProps = {
  held: HeldKey;
  label: string;
  /**
   * The first element in `children` that has a name for a screen reader, which
   * goes there after "Undo": a text, or the `Pressable` around it.
   */
  nameRef: RefObject<HostInstance | null>;
  /** For a list that moves the screen reader's place to the slim row. */
  undoRef?: (element: HostInstance | null) => void;
  /** For the slim row, such as the padding and the line that `children` bring along. */
  slimStyle?: StyleProp<ViewStyle>;
  children: ReactNode;
};

/**
 * A row of a list, or while its deletion is `held` a slim one that says so in
 * `label` and offers "Undo". The slim row is as high as the one it stands for,
 * so that no other row moves under a finger, neither now nor when the thing
 * comes back. Only when it is deleted does the row close.
 */
export function HeldRow(props: HeldRowProps) {
  // A list that uses its rows again gives them another thing.
  return <Row key={props.held} {...props} />;
}

function Row({
  held,
  label,
  nameRef,
  undoRef,
  slimStyle,
  children,
}: HeldRowProps) {
  const styles = useThemed(themedStyles);
  const phase = useSyncExternalStore(heldDeletions.subscribe, () =>
    heldDeletions.phase(held),
  );
  const endsAt = useSyncExternalStore(heldDeletions.subscribe, () =>
    heldDeletions.endsAt(held),
  );
  const isLargeText = useWindowDimensions().fontScale > ordinaryTextScale;
  // One that was gone before this was mounted has nothing left to close.
  const [height, setHeight] = useState(() =>
    phase === "gone" ? 0 : heldDeletions.height(held),
  );
  useEffect(() => {
    if (phase !== "none") heldDeletions.keepHeight(held, height);
  }, [phase, held, height]);

  const undoButton = useRef<HostInstance>(null);
  const shown = useRef(phase);
  const navigation = useNavigation();
  useEffect(() => {
    const before = shown.current;
    shown.current = phase;
    // What was pressed is gone, and with it the screen reader's place. When
    // time or the server changes the row, the place may be anywhere and stays,
    // as it does for the same row on a page that is not in front.
    const isPressed =
      (before === "none" && phase === "held") ||
      (before === "held" && phase === "none");
    if (!isPressed || !navigation.isFocused()) return;
    // The name of "Undo" says what was deleted, so nothing announces it too.
    const next = phase === "held" ? undoButton : nameRef;
    // A frame later, because React Native tells the screen reader at once, but
    // draws what is new only after this.
    const frame = requestAnimationFrame(() => {
      if (!next.current) return;
      AccessibilityInfo.sendAccessibilityEvent(next.current, "focus");
    });
    return () => cancelAnimationFrame(frame);
  }, [phase, navigation, nameRef]);

  const slim = (
    <View style={[styles.slim, slimStyle, { minHeight: Math.max(height, 44) }]}>
      {/* The name of "Undo" has all of it. */}
      <Text style={styles.label} numberOfLines={isLargeText ? undefined : 2}>
        {label}
      </Text>
      <Undo
        key={endsAt}
        ref={(element) => {
          undoButton.current = element;
          undoRef?.(element);
        }}
        held={held}
        label={label}
        isOffered={phase === "held"}
      />
    </View>
  );
  if (phase === "gone") return <Closing from={height}>{slim}</Closing>;
  return (
    <View onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}>
      {phase === "none" ? children : slim}
    </View>
  );
}

/** Unseen once it is too late, so that the words beside it do not move. */
function Undo({
  ref,
  held,
  label,
  isOffered,
}: {
  ref: Ref<HostInstance>;
  held: HeldKey;
  label: string;
  isOffered: boolean;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("common");
  // Less than the full time after scrolling or coming back to the screen.
  const [ms] = useState(() => heldDeletions.msLeft(held));
  return (
    <View
      accessibilityElementsHidden={!isOffered}
      importantForAccessibility={isOffered ? "auto" : "no-hide-descendants"}
      pointerEvents={isOffered ? "auto" : "none"}
      style={[styles.undo, !isOffered && styles.unseen]}
    >
      <RowButton
        ref={ref}
        label={t("action.undo")}
        accessibilityLabel={t("action.about", {
          word: t("action.undo"),
          about: label,
        })}
        icon={<Ring phase="undo" ms={ms} color={colors.ink} />}
        onPress={() => heldDeletions.undo(held)}
      />
    </View>
  );
}

/** Lets the rows below move up calmly over a row that is no more. */
function Closing({ from, children }: { from: number; children: ReactNode }) {
  const styles = useThemed(themedStyles);
  const share = useSharedValue(1);
  useEffect(() => {
    share.value = withTiming(0, {
      duration: closingMs,
      easing: Easing.out(Easing.cubic),
    });
  }, [share]);
  const closing = useAnimatedStyle(() => ({
    height: from * share.value,
    opacity: share.value,
  }));
  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.closing, closing]}
    >
      {children}
    </Animated.View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    // The button goes below where large words leave no room beside them.
    slim: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      alignContent: "center",
      columnGap: 12,
    },
    label: {
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: 120,
      fontSize: 14,
      lineHeight: 20,
      color: colors.inkMuted,
    },
    undo: { flexShrink: 1 },
    unseen: { opacity: 0 },
    closing: { overflow: "hidden" },
  }),
);
