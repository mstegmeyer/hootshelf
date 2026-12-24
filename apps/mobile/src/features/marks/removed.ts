import { useEffect, useRef } from "react";
import type { Mark } from "../../data/marks.ts";
import { deleteMark } from "./use-marks.ts";

const listeners = new Set<(mark: Mark) => void>();

/** Removes a highlight from its sheet, telling what is under it. */
export function removeHighlight(mark: Mark) {
  deleteMark(mark.id);
  for (const listener of listeners) listener(mark);
}

/** Runs when a highlight's sheet removed it, to offer bringing it back. */
export function useHighlightRemoved(onRemoved: (mark: Mark) => void) {
  const latest = useRef(onRemoved);
  latest.current = onRemoved;
  useEffect(() => {
    const listener = (mark: Mark) => latest.current(mark);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
}
