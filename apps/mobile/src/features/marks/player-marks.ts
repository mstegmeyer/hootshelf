import { chapterAt, clock, justMarkedMs, markAtMoment } from "@hootshelf/core";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { getMark, noteChanged } from "../../data/marks.ts";
import { localDb } from "../../local-db.ts";
import type { PlayerSession } from "../player/player-session.ts";
import { useSyncState } from "../sync/refresh.ts";
import { useNotice } from "./notice.ts";
import { deleteMark, draftOf, saveMark, useMarks } from "./use-marks.ts";

/** Saves what was typed as a mark's note, if the mark is still there. */
export function saveNote(id: string, opened: string, typed: string) {
  const mark = getMark(localDb, id);
  if (mark && noteChanged(mark, opened, typed)) {
    saveMark({ ...draftOf(mark), note: typed });
  }
}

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
  // The one whose note is being typed, as long as its book is the one playing.
  const [writingId, setWritingId] = useState<string | null>(null);
  const writing = marks.find((mark) => mark.id === writingId) ?? null;

  const toggle = () => {
    if (!session) return;
    // Out of the note first: taking the bookmark back would drop what is typed.
    if (writing) {
      setWritingId(null);
      return;
    }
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
    const offerNote = (id: string, at: number) => {
      setJustSet(id);
      show(t("added"), {
        text: t("savedAt", { time: clock(at) }),
        label: t("addNote"),
        onPress: () => setWritingId(id),
      });
    };
    const there = markAtMoment(marks, time);
    if (there) {
      offerNote(there.id, there.time ?? time);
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
    if (id) offerNote(id, time);
  };

  return {
    offered,
    marks,
    notice,
    justSet: Boolean(set),
    toggle,
    writing,
    leaveNote: () => setWritingId(null),
  };
}
