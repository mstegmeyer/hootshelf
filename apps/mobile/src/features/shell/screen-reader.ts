import { useSyncExternalStore } from "react";
import { AccessibilityInfo } from "react-native";

let isOn = false;
const listeners = new Set<() => void>();

const set = (next: boolean) => {
  isOn = next;
  for (const listener of listeners) listener();
};
void AccessibilityInfo.isScreenReaderEnabled().then(set);
AccessibilityInfo.addEventListener("screenReaderChanged", set);

/** Whether VoiceOver or TalkBack is on. */
export const isScreenReaderOn = () => isOn;

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useScreenReader = () =>
  useSyncExternalStore(subscribe, isScreenReaderOn);
