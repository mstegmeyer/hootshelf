import { toIsoDate } from "@hootshelf/core";
import { useSyncExternalStore } from "react";
import { AppState } from "react-native";

const onReturn = (listener: () => void) => {
  const subscription = AppState.addEventListener("change", listener);
  return () => subscription.remove();
};

/**
 * Today as `YYYY-MM-DD`, also on the morning after the app was left open. Asked
 * for in a component, the React Compiler keeps the day of the first drawing.
 */
export const useToday = () =>
  useSyncExternalStore(onReturn, () => toIsoDate(new Date()));
