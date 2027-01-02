import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";
import { useScreenReader } from "../shell/screen-reader.ts";

const shownMs = 6_000;

/** What was just done, and the one thing to do about it. */
export type Notice = {
  label: string;
  onPress: () => void;
  /** Said beside the button, where it is more than its label. */
  text?: string;
};

/** A notice that leaves by itself, unless a screen reader is on. */
export function useNotice() {
  const [notice, setNotice] = useState<Notice | null>(null);
  const screenReader = useScreenReader();
  useEffect(() => {
    if (!notice || screenReader) return;
    const timer = setTimeout(() => setNotice(null), shownMs);
    return () => clearTimeout(timer);
  }, [notice, screenReader]);

  const show = (announcement: string, next: Notice) => {
    AccessibilityInfo.announceForAccessibility(announcement);
    setNotice({
      ...next,
      onPress: () => {
        setNotice(null);
        next.onPress();
      },
    });
  };
  return { notice, show };
}
