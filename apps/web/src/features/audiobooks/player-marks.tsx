import { chapterAt, justMarkedMs, markAtMoment } from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import { Bookmark } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn";
import type { Mark } from "../marks/marks";
import { marksQuery } from "../marks/queries";
import { useMarkActions } from "../marks/use-mark-actions";
import { usePlayer, usePlayerTime } from "./player";

/** The playing book's bookmarks, and what the player does with them. */
export function usePlayerMarks() {
  const { playing } = usePlayer();
  const query = useQuery({
    ...marksQuery(playing?.bookId ?? ""),
    enabled: playing !== null,
  });
  const [noted, setNoted] = useState<Mark | null>(null);
  const actions = useMarkActions(setNoted);
  // The one set a moment ago, which the button takes back.
  const [justSet, setJustSet] = useState<string | null>(null);
  useEffect(() => {
    if (justSet === null) return;
    const timer = setTimeout(() => setJustSet(null), justMarkedMs);
    return () => clearTimeout(timer);
  }, [justSet]);

  const marks = (query.data ?? []).filter((mark) => mark.format === "audio");
  return {
    query,
    marks,
    actions,
    noted,
    setNoted,
    justSet: marks.find((mark) => mark.id === justSet),
    setJustSet,
  };
}

export type PlayerMarks = ReturnType<typeof usePlayerMarks>;

/** Sets a bookmark at this moment, or takes back the one just set. */
export function MarkButton({
  marks,
  className,
}: {
  marks: PlayerMarks;
  className?: string;
}) {
  const { t } = useTranslation("marks");
  const { playing, line } = usePlayer();
  const time = usePlayerTime();
  const { justSet } = marks;
  const label = justSet ? t("removeBookmark") : t("bookmarkMoment");

  const toggle = () => {
    if (justSet) {
      marks.setJustSet(null);
      marks.actions.remove(justSet);
      return;
    }
    if (!playing || !line) return;
    const there = markAtMoment(marks.marks, time);
    if (there) {
      marks.setJustSet(there.id);
      marks.actions.offerNote(there);
      return;
    }
    const chapter = chapterAt(line, time);
    const added = marks.actions.add({
      bookId: playing.bookId,
      format: "audio",
      locator: JSON.stringify({
        title: chapter.title,
        time: Math.max(0, time - chapter.start),
      }),
      time,
      duration: line.duration,
    });
    marks.setJustSet(added.id);
  };

  return (
    <button
      type="button"
      aria-pressed={Boolean(justSet)}
      aria-label={label}
      title={label}
      disabled={!marks.query.data}
      onClick={toggle}
      className={cn(
        "flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-ink hover:bg-sidebar md:size-10",
        className,
      )}
    >
      <Bookmark
        aria-hidden
        size={20}
        fill={justSet ? "currentColor" : "none"}
      />
    </button>
  );
}
