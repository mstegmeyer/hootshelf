import { todayIso } from "@hootshelf/core";
import { useSyncExternalStore } from "react";
import { AppState } from "react-native";

const msToMidnight = () => {
  const now = new Date();
  return (
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() -
    now.getTime()
  );
};

/** Timers rest in the background, so the day is asked for on coming back too. */
export function subscribeToday(listener: () => void) {
  let timer: ReturnType<typeof setTimeout>;
  const wait = () => {
    timer = setTimeout(() => {
      listener();
      wait();
    }, msToMidnight());
  };
  wait();
  const subscription = AppState.addEventListener("change", (state) => {
    if (state === "active") listener();
  });
  return () => {
    clearTimeout(timer);
    subscription.remove();
  };
}

/**
 * Today as `YYYY-MM-DD`, also once the day changes while the app is open.
 * `todayIso()` in a component keeps the day of its first drawing, because the
 * React Compiler sees nothing that it depends on.
 */
export const useToday = () => useSyncExternalStore(subscribeToday, todayIso);
