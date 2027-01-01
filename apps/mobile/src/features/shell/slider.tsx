import { useEffect, useRef } from "react";
import { PanResponder, StyleSheet, View } from "react-native";
import { themed, useThemed } from "../../use-colors.ts";
import { announceNow } from "./announce.tsx";
import type { Palette } from "./palette.ts";
import { valueAt as sliderValueAt, thumbGrip } from "./slider-math.ts";
import { TouchHold } from "./touch-hold";

const thumb = 24;

export function ReaderSlider({
  value,
  min,
  max,
  step,
  label,
  valueText,
  palette,
  ticks,
  onChange,
  onRelease,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  label: string;
  valueText: string;
  palette: Palette;
  /** Values marked on the track. */
  ticks?: number[];
  onChange(value: number): void;
  onRelease(value: number): void;
}) {
  const styles = useThemed(themedStyles);
  const touchWidth = useRef(1);
  const geometry = useRef({ left: 0, width: 1 });
  const latest = useRef({ min, max, step, onChange, onRelease });
  latest.current = { min, max, step, onChange, onRelease };

  const grip = useRef<number | null>(null);
  const travelled = useRef(false);
  const dragged = useRef(value);
  const current = useRef(value);
  current.current = value;

  const valueAt = (pageX: number) =>
    sliderValueAt(
      pageX - (grip.current ?? 0),
      geometry.current.left,
      geometry.current.width,
      latest.current,
    );

  const drag = (pageX: number) => {
    dragged.current = valueAt(pageX);
    latest.current.onChange(dragged.current);
  };

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => {
        const { pageX, locationX } = event.nativeEvent;
        geometry.current = {
          left: pageX - locationX + thumb / 2,
          width: Math.max(1, touchWidth.current - thumb),
        };
        grip.current = thumbGrip(
          pageX,
          geometry.current.left,
          geometry.current.width,
          current.current,
          latest.current,
        );
        travelled.current = false;
        if (grip.current === null) {
          travelled.current = true;
          drag(pageX);
        }
      },
      onPanResponderMove: (event, gesture) => {
        if (!travelled.current && gesture.dx === 0) return;
        travelled.current = true;
        drag(event.nativeEvent.pageX);
      },
      onPanResponderRelease: (event) => {
        if (travelled.current)
          latest.current.onRelease(valueAt(event.nativeEvent.pageX));
      },
      // The system took the touch: keep where the finger had got to.
      onPanResponderTerminate: () => {
        if (travelled.current) latest.current.onRelease(dragged.current);
      },
    }),
  ).current;

  // TalkBack, unlike VoiceOver, does not read the value it has changed.
  const stepped = useRef(false);
  useEffect(() => {
    if (!stepped.current) return;
    stepped.current = false;
    announceNow(valueText);
  }, [valueText]);

  const nudge = step ?? (max - min) / 50;
  const share = max > min ? (value - min) / (max - min) : 0;
  const clamped = Math.min(1, Math.max(0, share));

  return (
    <TouchHold style={styles.hold}>
      <View
        {...responder.panHandlers}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: valueText }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(event) => {
          const direction =
            event.nativeEvent.actionName === "increment" ? 1 : -1;
          const next = Math.min(max, Math.max(min, value + direction * nudge));
          stepped.current = process.env.EXPO_OS === "android" && next !== value;
          latest.current.onRelease(next);
        }}
        onLayout={(event) => {
          touchWidth.current = event.nativeEvent.layout.width;
        }}
        style={styles.touch}
      >
        <View
          style={[styles.track, { backgroundColor: palette.track }]}
          pointerEvents="none"
        >
          <View
            style={[
              styles.filled,
              { backgroundColor: palette.accent, width: `${clamped * 100}%` },
            ]}
          />
          {ticks?.map((tick) => (
            <View
              key={tick}
              style={[
                styles.tick,
                {
                  backgroundColor: palette.ink,
                  left: `${((tick - min) / Math.max(1, max - min)) * 100}%`,
                },
              ]}
            />
          ))}
          <View style={[styles.thumb, { left: `${clamped * 100}%` }]} />
        </View>
      </View>
    </TouchHold>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    hold: { marginHorizontal: -thumb / 2 },
    touch: {
      height: 44,
      justifyContent: "center",
      paddingHorizontal: thumb / 2,
    },
    track: { height: 4, borderRadius: 2 },
    filled: { height: 4, borderRadius: 2 },
    tick: { position: "absolute", top: -4, width: 2, height: 12 },
    thumb: {
      position: "absolute",
      top: -(thumb - 4) / 2,
      width: thumb,
      height: thumb,
      marginLeft: -thumb / 2,
      borderRadius: thumb / 2,
      backgroundColor: colors.white,
      shadowColor: colors.shadow,
      shadowOpacity: 0.25,
      shadowRadius: 3,
      shadowOffset: { width: 0, height: 1 },
      // Android draws no shadow* props, and a white thumb on a light sheet would vanish.
      ...(process.env.EXPO_OS === "android" && { elevation: 3 }),
    },
  }),
);
