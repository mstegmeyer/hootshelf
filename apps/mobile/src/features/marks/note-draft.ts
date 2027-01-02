import { useEffect, useRef, useState } from "react";
import { noteMark } from "../../data/queue.ts";
import { whenInterrupted } from "../shell/while-active.ts";
import { saveChange } from "../sync/save-change.ts";

/**
 * A mark's note while it is typed: kept by `keep`, when the field's page
 * closes and when the app is left. Only what was typed is written, so that a
 * note changed elsewhere meanwhile stays.
 */
export function useNoteDraft(id: string, note: string | null | undefined) {
  const [value, setValue] = useState(note ?? "");
  const unsaved = useRef<string | null>(null);
  const keep = () => {
    const text = unsaved.current;
    if (text === null) return;
    unsaved.current = null;
    saveChange((db, actor) => {
      noteMark(db, actor, id, text);
    });
  };
  const latest = useRef(keep);
  latest.current = keep;
  useEffect(() => {
    const stop = whenInterrupted(() => latest.current());
    return () => {
      stop();
      latest.current();
    };
  }, []);
  return {
    value,
    /** The typed text that is not written yet. */
    unsaved,
    type: (text: string) => {
      setValue(text);
      unsaved.current = text;
    },
    keep,
  };
}
