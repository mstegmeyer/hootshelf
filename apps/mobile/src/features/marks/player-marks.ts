import { chapterAt, justMarkedMs, markAtMoment } from "@hootshelf/core";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { PlayerSession } from "../player/player-session.ts";
import { useSyncState } from "../sync/refresh.ts";
import { useNotice } from "./notice.ts";
import {
  deleteMark,
  draftOf,
  editNote,
  saveMark,
  useMarks,
} from "./use-marks.ts";

/** The playing book's bookmarks, and the button that sets one. */
export function usePlayerMarks(session: PlayerSession | null) {
  const { t } = useTranslation("marks");
  const offered = useSyncState().marks;
  const marks = useMarks(session?.bookId ?? "").filter(
    (mark) => mark.format === "audio",
  );
  const { notice, show } = useNotice();
  // The one set a moment ago, which the button takes back.
  const [justSet, setJustSet] = useState<string | null>(null);
  useEffect(() => {
    if (justSet === null) return;
    const timer = setTimeout(() => setJustSet(null), justMarkedMs);
    return () => clearTimeout(timer);
  }, [justSet]);
  const set = marks.find((mark) => mark.id === justSet);

  const toggle = () => {
    if (!session) return;
    if (set) {
      setJustSet(null);
      deleteMark(set.id);
      show(t("removed"), {
        label: `${t("removed")} · ${t("undo")}`,
        onPress: () => saveMark(draftOf(set)),
      });
      return;
    }
    const chapter = chapterAt(session.line, session.time);
    const time = Math.round(session.time);
    const offerNote = (id: string) => {
      setJustSet(id);
      show(t("added"), {
        label: t("addNote"),
        onPress: () => router.push(editNote(id)),
      });
    };
    const there = markAtMoment(marks, time);
    if (there) {
      offerNote(there.id);
      return;
    }
    const id = saveMark({
      bookId: session.bookId,
      format: "audio",
      locator: JSON.stringify({
        title: chapter.title,
        time: Math.max(0, time - chapter.start),
      }),
      time,
      duration: session.line.duration,
    });
    if (id) offerNote(id);
  };

  return { offered, marks, notice, justSet: Boolean(set), toggle };
}
