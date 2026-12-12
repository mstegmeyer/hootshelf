import { useRef } from "react";
import {
  type HostInstance,
  PanResponder,
  StyleSheet,
  View,
} from "react-native";
import type { Palette } from "./palette.ts";

const thumb = 24;

export function ReaderSlider({
  value,
  min,
  max,
  step,
  label,
  valueText,
  palette,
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
  onChange(value: number): void;
  onRelease(value: number): void;
}) {
  const track = useRef<HostInstance>(null);
  const geometry = useRef({ left: 0, width: 1 });
  const latest = useRef({ min, max, step, onChange, onRelease });
  latest.current = { min, max, step, onChange, onRelease };

  const valueAt = (pageX: number) => {
    const { min, max, step } = latest.current;
    const share = Math.min(
      1,
      Math.max(0, (pageX - geometry.current.left) / geometry.current.width),
    );
    const raw = min + share * (max - min);
    return step ? Math.min(max, Math.round(raw / step) * step) : raw;
  };

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => {
        const pageX = event.nativeEvent.pageX;
        track.current?.measureInWindow((left, _top, width) => {
          geometry.current = { left, width: Math.max(1, width) };
          latest.current.onChange(valueAt(pageX));
        });
      },
      onPanResponderMove: (event) =>
        latest.current.onChange(valueAt(event.nativeEvent.pageX)),
      onPanResponderRelease: (event) =>
        latest.current.onRelease(valueAt(event.nativeEvent.pageX)),
    }),
  ).current;

  const nudge = step ?? (max - min) / 50;
  const share = max > min ? (value - min) / (max - min) : 0;
  const clamped = Math.min(1, Math.max(0, share));

  return (
    <View
      {...responder.panHandlers}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: valueText }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(event) => {
        const direction = event.nativeEvent.actionName === "increment" ? 1 : -1;
        latest.current.onRelease(
          Math.min(max, Math.max(min, value + direction * nudge)),
        );
      }}
      style={styles.touch}
    >
      <View
        ref={track}
        style={[styles.track, { backgroundColor: palette.track }]}
        pointerEvents="none"
      >
        <View
          style={[
            styles.filled,
            { backgroundColor: palette.accent, width: `${clamped * 100}%` },
          ]}
        />
        <View style={[styles.thumb, { left: `${clamped * 100}%` }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  touch: { height: 44, justifyContent: "center" },
  track: { height: 4, borderRadius: 2 },
  filled: { height: 4, borderRadius: 2 },
  thumb: {
    position: "absolute",
    top: -(thumb - 4) / 2,
    width: thumb,
    height: thumb,
    marginLeft: -thumb / 2,
    borderRadius: thumb / 2,
    backgroundColor: "#fff",
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },
});
