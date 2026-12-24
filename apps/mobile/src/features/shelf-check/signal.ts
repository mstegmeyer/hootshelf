import { requireNativeModule } from "expo";
import {
  ImpactFeedbackStyle,
  impactAsync,
  NotificationFeedbackType,
  notificationAsync,
} from "expo-haptics";

/** One short sound for a book that is right, two for one to put aside. */
export type Signal = "fits" | "aside";

const sounds = requireNativeModule<{ play(signal: Signal): void }>("ScanSound");

/** Answers a scan without a look at the phone: a sound and a vibration. */
export function signal(answer: Signal) {
  sounds.play(answer);
  if (answer === "fits") impactAsync(ImpactFeedbackStyle.Medium);
  else notificationAsync(NotificationFeedbackType.Warning);
}
