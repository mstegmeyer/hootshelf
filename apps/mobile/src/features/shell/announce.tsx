import { useEffect } from "react";
import {
  AccessibilityInfo,
  type StyleProp,
  Text,
  type TextStyle,
} from "react-native";

/**
 * Speaks a message with the screen reader. The text that shows it must not be
 * a live region too: TalkBack would speak it twice.
 */
export function announce(message: string) {
  // Without `queue`, iOS cuts off a message that appeared together with this one.
  AccessibilityInfo.announceForAccessibilityWithOptions(message, {
    queue: true,
  });
}

/** Speaks a message in place of the one still being spoken. */
export function announceNow(message: string) {
  AccessibilityInfo.announceForAccessibility(message);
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
