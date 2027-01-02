import {
  ImpactFeedbackStyle,
  impactAsync,
  NotificationFeedbackType,
  notificationAsync,
  selectionAsync,
} from "expo-haptics";

const vibrations = {
  press: () => impactAsync(ImpactFeedbackStyle.Light),
  done: () => notificationAsync(NotificationFeedbackType.Success),
  failed: () => notificationAsync(NotificationFeedbackType.Error),
  tick: () => selectionAsync(),
};

/** Lets the hand feel what happened. */
export function feel(what: keyof typeof vibrations): void {
  // Some Android devices have no motor and refuse, which nobody needs to know.
  vibrations[what]().catch(() => {});
}
