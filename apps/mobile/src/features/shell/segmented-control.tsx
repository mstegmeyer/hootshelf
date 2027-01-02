import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import { useLayoutEffect, useRef, useState } from "react";
import {
  type LayoutChangeEvent,
  PanResponder,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
} from "react-native";
import Animated, {
  Easing,
  FadeIn,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { corners } from "../../theme.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { readerSegments, type SegmentColors } from "./palette.ts";
import { PlatformSymbol, type SymbolName } from "./symbol.tsx";
import { TouchHold } from "./touch-hold";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const timing = { duration: 250, easing: Easing.out(Easing.cubic) };
const resize = LinearTransition.duration(timing.duration).easing(timing.easing);
const reveal = FadeIn.duration(150).delay(100);
const glass = isLiquidGlassAvailable();

const inset = 3;
const segmentCorner = corners.control - inset;
const gap = 2;
/** A touch that moves less than this is a tap, not a drag. */
const tapSlop = 8;
/** The share of the row a segment takes: a chosen one with an icon is wider. */
const spelledOut = 3;

/**
 * A few exclusive choices side by side, as the web's segmented buttons.
 * `value` is undefined while none is chosen. `lines` lets labels too long
 * for their share of the row wrap, as the web's four Add tabs do. An option
 * with an `icon` shows its label only while chosen, and is then wider.
 * `fitted` is for choices whose number is not known, such as a household's
 * people: each segment is as wide as its label needs, and the row scrolls
 * sideways when they do not all fit.
 *
 * The chosen segment's background slides to a tapped one at once, on the UI
 * thread, and `onChange` runs a frame later: a change that makes every
 * screen read the local copy again then no longer holds the tap back. If
 * `value` does not follow, the background slides back.
 *
 * As on iOS, the chosen segment can be dragged to another, which is chosen on
 * release. A touch that lands on it stays with it (`TouchHold`), so the page
 * neither scrolls nor swipes back; elsewhere they do. While held, the chosen
 * background swells and, where the system has it, turns to glass.
 */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  onClear,
  lines = 1,
  fitted = false,
  readerDark,
}: {
  label: string;
  options: {
    value: T;
    label: string;
    /** What a screen reader says instead of a label such as "15". */
    accessibilityLabel?: string;
    icon?: SymbolName;
    disabled?: boolean;
  }[];
  value: T | undefined;
  onChange: (value: T) => void;
  /** For a choice that may be left open: a tap on the chosen option. */
  onClear?: () => void;
  lines?: number;
  fitted?: boolean;
  /** In the reader's sheets: whether its theme is dark, whatever the device is. */
  readerDark?: boolean;
}) {
  const appColors = useColors();
  const appStyles = useThemed(themedStyles);
  const inReader = readerDark !== undefined;
  const readerTheme = readerDark ? "dark" : "light";
  const colors = inReader ? readerSegments[readerTheme] : appColors;
  const styles = inReader ? readerStyles[readerTheme] : appStyles;
  const [tapped, setTapped] = useState<T | null>(null);
  const [holding, setHolding] = useState(false);
  const shown = tapped ?? value;
  const latest = useRef({ shown, options, onChange, onClear });
  latest.current = { shown, options, onChange, onClear };
  const grabbedAt = useRef(0);
  const dragged = useRef<T | null>(null);
  const moved = useRef(false);
  const trackWidth = useRef(0);
  const contentWidth = useRef(0);
  const frames = useRef(new Map<T, { x: number; width: number }>());
  const scroller = useRef<ScrollViewInstance>(null);
  const [overflows, setOverflows] = useState(false);
  const visible = useRef(false);
  const drawn = useRef(false);
  const x = useSharedValue(0);
  const width = useSharedValue(0);
  const opacity = useSharedValue(0);
  const held = useSharedValue(0);
  const thumbStyle = useAnimatedStyle(() => ({
    left: x.value,
    width: width.value,
    opacity: opacity.value,
    transform: [
      { scaleX: 1 + 0.04 * held.value },
      { scaleY: 1 + 0.15 * held.value },
    ],
  }));
  const gripStyle = useAnimatedStyle(() => ({
    left: x.value,
    width: width.value,
  }));
  const surfaceStyle = useAnimatedStyle(() => ({
    opacity: glass ? 1 - held.value : 1,
  }));

  /**
   * Where `option` lies in the track while `chosen` is chosen, worked out from
   * the flex shares rather than measured: the segments' own layout of a new
   * choice arrives only after the background has set off. Fitted segments
   * have no shares, so theirs is measured.
   */
  const frameOf = (option: T | undefined, chosen: T | undefined) => {
    const all = latest.current.options;
    if (option === undefined) return undefined;
    if (fitted) return frames.current.get(option);
    if (trackWidth.current === 0) return undefined;
    const share = (o: (typeof all)[number]) =>
      o.icon !== undefined && o.value === chosen ? spelledOut : 1;
    const shares = all.reduce((sum, o) => sum + share(o), 0);
    const unit =
      (trackWidth.current - 2 * inset - gap * (all.length - 1)) / shares;
    let x = inset;
    for (const o of all) {
      const width = share(o) * unit;
      if (o.value === option) return { x, width };
      x += width + gap;
    }
    return undefined;
  };

  const moveThumb = () => {
    const frame = frameOf(shown, shown);
    if (!frame) {
      if (visible.current) opacity.value = withTiming(0, timing);
      visible.current = false;
      return;
    }
    if (visible.current) {
      x.value = withTiming(frame.x, timing);
      width.value = withTiming(frame.width, timing);
    } else {
      x.value = frame.x;
      width.value = frame.width;
      opacity.value = drawn.current ? withTiming(1, timing) : 1;
    }
    visible.current = true;
    drawn.current = true;
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: the thumb follows the shown choice
  useLayoutEffect(moveThumb, [shown]);

  const measure = (event: LayoutChangeEvent) => {
    trackWidth.current = event.nativeEvent.layout.width;
    setOverflows(contentWidth.current > trackWidth.current);
    moveThumb();
  };

  const measureContent = (width: number) => {
    contentWidth.current = width;
    setOverflows(width > trackWidth.current);
  };

  const measureSegment = (option: T, event: LayoutChangeEvent) => {
    const { x, width } = event.nativeEvent.layout;
    frames.current.set(option, { x, width });
    if (option === shown) moveThumb();
  };

  const bringIntoView = (option: T) => {
    const frame = frames.current.get(option);
    if (!frame) return;
    scroller.current?.scrollTo({
      x: frame.x + frame.width / 2 - trackWidth.current / 2,
    });
  };

  const press = (option: T) => {
    setTapped(option);
    bringIntoView(option);
    requestAnimationFrame(() => {
      setTapped(null);
      latest.current.onChange(option);
    });
  };

  const hold = (on: boolean) => {
    setHolding(on);
    held.value = withTiming(on ? 1 : 0, timing);
  };

  /**
   * The enabled option whose centre is nearest `x` in the track: with the
   * chosen segment wider than the rest, the one under the finger would hold
   * on to it too long.
   */
  const optionAt = (x: number) => {
    let nearest: T | null = null;
    let distance = Number.POSITIVE_INFINITY;
    const { options, shown } = latest.current;
    for (const option of options) {
      const frame = frameOf(option.value, shown);
      if (!frame || option.disabled) continue;
      const away = Math.abs(frame.x + frame.width / 2 - x);
      if (away < distance) {
        nearest = option.value;
        distance = away;
      }
    }
    return nearest;
  };

  const endDrag = (choose: boolean) => {
    const option = dragged.current;
    dragged.current = null;
    hold(false);
    if (option === null) return;
    if (choose) press(option);
    else setTapped(null);
  };

  const grip = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => {
        const { shown } = latest.current;
        const frame = frameOf(shown, shown);
        grabbedAt.current = (frame?.x ?? 0) + event.nativeEvent.locationX;
        moved.current = false;
        // A tap on it chooses it once more, which a caller may want to keep.
        dragged.current = shown ?? null;
        hold(true);
      },
      onPanResponderMove: (_event, gesture) => {
        moved.current ||= Math.hypot(gesture.dx, gesture.dy) >= tapSlop;
        const option = optionAt(grabbedAt.current + gesture.dx);
        if (option === null) return;
        dragged.current = option;
        setTapped(option);
      },
      onPanResponderRelease: () => {
        const { onClear } = latest.current;
        if (moved.current || !onClear) return endDrag(true);
        endDrag(false);
        onClear();
      },
      // The system took the touch: go back to the chosen option.
      onPanResponderTerminate: () => endDrag(false),
    }),
  ).current;

  const row = (
    <>
      <Animated.View style={[styles.thumb, thumbStyle]}>
        <Animated.View style={[styles.surface, surfaceStyle]} />
        {glass && (
          <GlassView
            glassEffectStyle={{
              style: holding ? "clear" : "none",
              animate: true,
              animationDuration: timing.duration / 1000,
            }}
            style={styles.lens}
          />
        )}
      </Animated.View>
      {options.map((option) => {
        const selected = option.value === shown;
        const disabled = option.disabled ?? false;
        return (
          <AnimatedPressable
            key={option.value}
            layout={resize}
            accessibilityRole="button"
            accessibilityLabel={option.accessibilityLabel ?? option.label}
            accessibilityState={{ selected, disabled }}
            disabled={disabled}
            onPress={() =>
              selected && onClear ? onClear() : press(option.value)
            }
            onLayout={
              fitted
                ? (event) => measureSegment(option.value, event)
                : undefined
            }
            style={[
              styles.segment,
              fitted ? styles.fitted : styles.share,
              option.icon !== undefined && selected && styles.spelledOut,
            ]}
          >
            {option.icon && (
              <PlatformSymbol
                name={option.icon}
                size={18}
                color={
                  disabled
                    ? colors.control
                    : selected
                      ? colors.onSegmentSelected
                      : colors.inkNav
                }
                contain
              />
            )}
            {(option.icon === undefined || selected) && (
              <Animated.Text
                entering={option.icon ? reveal : undefined}
                numberOfLines={lines}
                adjustsFontSizeToFit={!fitted}
                minimumFontScale={0.8}
                style={[
                  styles.label,
                  selected && styles.labelSelected,
                  disabled && styles.labelDisabled,
                ]}
              >
                {option.label}
              </Animated.Text>
            )}
          </AnimatedPressable>
        );
      })}
      {shown !== undefined && (
        <Animated.View
          style={[styles.grip, gripStyle]}
          importantForAccessibility="no-hide-descendants"
        >
          <TouchHold style={StyleSheet.absoluteFill} {...grip.panHandlers} />
        </Animated.View>
      )}
    </>
  );

  if (!fitted) {
    return (
      <View
        accessibilityLabel={label}
        style={[styles.track, styles.row]}
        onLayout={measure}
      >
        {row}
      </View>
    );
  }
  return (
    <ScrollView
      ref={scroller}
      horizontal
      // A row that fits must not rubber-band, nor take the drag of the chosen
      // segment on Android, where nothing holds the touch.
      scrollEnabled={overflows}
      showsHorizontalScrollIndicator={false}
      accessibilityLabel={label}
      style={[styles.track, styles.scroller]}
      contentContainerStyle={[styles.row, styles.filling]}
      onLayout={measure}
      onContentSizeChange={measureContent}
    >
      {row}
    </ScrollView>
  );
}

const createStyles = (colors: SegmentColors) =>
  StyleSheet.create({
    track: {
      borderRadius: corners.control,
      backgroundColor: colors.segmentTrack,
    },
    row: { flexDirection: "row", gap, padding: inset },
    scroller: { flexGrow: 0 },
    filling: { flexGrow: 1 },
    thumb: { position: "absolute", top: inset, bottom: inset },
    surface: {
      ...StyleSheet.absoluteFill,
      borderRadius: segmentCorner,
      backgroundColor: colors.segmentSelected,
      boxShadow: "0 1px 3px rgba(0, 0, 0, 0.12)",
    },
    lens: { ...StyleSheet.absoluteFill, borderRadius: segmentCorner },
    grip: { position: "absolute", top: 0, bottom: 0 },
    segment: {
      flexDirection: "row",
      gap: 6,
      minHeight: 44,
      paddingHorizontal: 4,
      borderRadius: segmentCorner,
      overflow: "hidden",
      alignItems: "center",
      justifyContent: "center",
    },
    share: { flex: 1 },
    fitted: { flexGrow: 1, paddingHorizontal: 12 },
    spelledOut: { flex: spelledOut },
    label: {
      flexShrink: 1,
      fontSize: 13,
      lineHeight: 16,
      fontWeight: "500",
      color: colors.inkNav,
      textAlign: "center",
    },
    labelSelected: { fontWeight: "600", color: colors.onSegmentSelected },
    labelDisabled: { color: colors.control },
  });

const themedStyles = themed(createStyles);
const readerStyles = {
  light: createStyles(readerSegments.light),
  dark: createStyles(readerSegments.dark),
};
