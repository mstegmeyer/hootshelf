// What the moment of a finished book and its entry later on are made of: each
// choice is kept at once and says so.

import { actionTimes } from "@hootshelf/core";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { setReview } from "../../data/queue.ts";
import { useReadingRefusal } from "../reading/refusal.ts";
import { announce } from "../shell/announce.tsx";
import { PlatformSymbol } from "../shell/symbol.tsx";
import { whenInterrupted } from "../shell/while-active.ts";
import { saveChange } from "../sync/save-change.ts";

/** A note is kept this long after the last letter. */
const noteRest = 1000;

export type Control = "stars" | "format" | "note" | "start" | "day";
type Change = Parameters<typeof saveChange>[0];

export function useReadingChoices(
  bookId: string,
  readingId: string,
  note: string | null | undefined,
) {
  const { t } = useTranslation("finish");
  const refusalMessage = useReadingRefusal();
  const [typed, setTyped] = useState(note ?? "");
  const [problem, setProblem] = useState<{
    control: Control | null;
    text: string;
  } | null>(null);
  const [saved, setSaved] = useState<Control | null>(null);
  const savedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const noteTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const unsaved = useRef<string | null>(null);

  const change = (control: Control, write: Change) => {
    const refused = saveChange(write);
    setProblem(
      refused ? { control, text: refusalMessage(refused) } : null,
    );
    if (refused) return;
    setSaved(control);
    announce(t("saved"));
    clearTimeout(savedTimer.current);
    savedTimer.current = setTimeout(() => setSaved(null), actionTimes.done);
  };
  const review = (
    control: Control,
    fields: Partial<Parameters<typeof setReview>[2]>,
  ) =>
    change(control, (db, actor) =>
      setReview(db, actor, { ...fields, bookId, readingId }),
    );
  const keepNote = () => {
    clearTimeout(noteTimer.current);
    const text = unsaved.current;
    if (text === null) return;
    unsaved.current = null;
    review("note", { note: text });
  };
  // What leaves the screen for any reason takes the note as typed last.
  const latestKeepNote = useRef(keepNote);
  latestKeepNote.current = keepNote;
  useEffect(() => {
    const stop = whenInterrupted(() => latestKeepNote.current());
    return () => {
      stop();
      latestKeepNote.current();
      clearTimeout(savedTimer.current);
    };
  }, []);

  const typeNote = (text: string) => {
    setTyped(text);
    unsaved.current = text;
    clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => latestKeepNote.current(), noteRest);
  };
  return {
    change,
    review,
    note: typed,
    typeNote,
    keepNote,
    saved,
    problem,
    setProblem,
  };
}

/** "Saved" under a control, whose room stays while it says nothing. */
export function SavedLine({ shown, color }: { shown: boolean; color: string }) {
  const { t } = useTranslation("finish");
  return (
    <View style={styles.saved}>
      {shown && (
        <>
          <PlatformSymbol name="checkmark" size={12} color={color} />
          <Text style={[styles.savedText, { color }]}>{t("saved")}</Text>
        </>
      )}
    </View>
  );
}

/** One control for a screen reader, which raises and lowers the rating. */
export function RatingStars({
  rating,
  onChange,
  on,
  off,
}: {
  rating: number | null;
  onChange: (rating: number | null) => void;
  on: string;
  off: string;
}) {
  const { t } = useTranslation(["finish", "reading"]);
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={t("reading:review.rating")}
      accessibilityValue={{
        text: rating ? t("reading:review.stars", { rating }) : t("noRating"),
      }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={({ nativeEvent }) => {
        const step = nativeEvent.actionName === "increment" ? 1 : -1;
        const to = Math.min(5, (rating ?? 0) + step);
        onChange(to > 0 ? to : null);
      }}
      style={styles.stars}
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable
          key={n}
          accessible={false}
          onPress={() => onChange(n === rating ? null : n)}
          style={styles.star}
        >
          <Text
            allowFontScaling={false}
            style={[styles.starText, { color: n <= (rating ?? 0) ? on : off }]}
          >
            {n <= (rating ?? 0) ? "★" : "☆"}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  saved: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 4,
    minHeight: 18,
  },
  savedText: { fontSize: 13, lineHeight: 18 },
  stars: { flexDirection: "row", justifyContent: "center", marginTop: 4 },
  star: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  starText: { fontSize: 36 },
});
