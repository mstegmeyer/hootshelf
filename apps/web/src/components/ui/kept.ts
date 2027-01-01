import { createContext, useContext, useState } from "react";

/**
 * What was unfolded and typed, for content that is drawn anew while it stays
 * open, such as a sheet that becomes a column when the window is resized.
 */
export const Kept = createContext<Map<string, unknown> | undefined>(undefined);

/** `useState` that survives that, where a `Kept` is around. */
export function useKept<T>(key: string, initial: T) {
  const kept = useContext(Kept);
  const [value, setValue] = useState<T>(() =>
    kept?.has(key) ? (kept.get(key) as T) : initial,
  );
  kept?.set(key, value);
  return [value, setValue] as const;
}
