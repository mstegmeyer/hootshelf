import { useRef } from "react";
import type { TextInputInstance } from "react-native";

/**
 * The props that select a field's text also where `autoFocus` gives it the
 * focus: iOS heeds `selectTextOnFocus` only when it is asked for the focus, and
 * a sheet's field cannot be asked before the sheet has come up.
 */
export function useSelectedOnFocus(text: string) {
  const ref = useRef<TextInputInstance>(null);
  return {
    ref,
    selectTextOnFocus: true,
    onFocus: () => {
      if (process.env.EXPO_OS !== "ios") return;
      ref.current?.setSelection(0, text.length);
    },
  };
}
