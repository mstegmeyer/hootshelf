import { useEffect } from "react";
import {
  AccessibilityInfo,
  type StyleProp,
  Text,
  type TextStyle,
} from "react-native";

/**
 * Speaks a message with VoiceOver. iOS only: TalkBack reads a live region
 * itself and would speak it twice.
 */
export function announce(message: string) {
  if (process.env.EXPO_OS === "ios") {
    AccessibilityInfo.announceForAccessibility(message);
  }
}

/** Speaks a message of the screen when it appears or changes. */
export function useAnnounce(message: string | null | undefined | false) {
  useEffect(() => {
    if (message) announce(message);
  }, [message]);
}

/** A message that is also spoken. */
export function AlertText({
  style,
  children,
}: {
  style: StyleProp<TextStyle>;
  children: string;
}) {
  useAnnounce(children);
  return (
    <Text style={style} accessibilityRole="alert">
      {children}
    </Text>
  );
}
