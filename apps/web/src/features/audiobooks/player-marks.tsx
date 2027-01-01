import {
  chapterAt,
  clock,
  justMarkedMs,
  markAtMoment,
  maxMarkNote,
} from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import { Bookmark } from "lucide-react";
import { type Ref, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { EditInPlace } from "../../components/ui/edit-in-place";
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
function MarkButton({
  marks,
  ref,
}: {
  marks: PlayerMarks;
  ref: Ref<HTMLButtonElement>;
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
      return;
    }
    const chapter = chapterAt(line, time);
    // The button itself says so, and offers the note.
    const added = marks.actions.add(
      {
        bookId: playing.bookId,
        format: "audio",
        locator: JSON.stringify({
          title: chapter.title,
          time: Math.max(0, time - chapter.start),
        }),
        time,
        duration: line.duration,
      },
      { quiet: true },
    );
    marks.setJustSet(added.id);
  };

  return (
    <Button
      ref={ref}
      variant="glass"
      aria-pressed={Boolean(justSet)}
      title={label}
      // Never `disabled`: it keeps the focus.
      blocked={!marks.query.data}
      onClick={toggle}
      className="rounded-full tabular-nums"
    >
      <Bookmark
        aria-hidden
        size={18}
        fill={justSet ? "currentColor" : "none"}
      />
      {justSet?.time != null
        ? t("savedAt", { time: clock(justSet.time) })
        : label}
    </Button>
  );
}

/**
 * The bookmark button, and beside it the note of the bookmark just set, which
 * is written here, also for one chosen in the list.
 */
export function BookmarkControls({ marks }: { marks: PlayerMarks }) {
  const { t } = useTranslation(["marks", "audiobooks"]);
  const { noted, justSet, setNoted } = marks;
  const mark = noted && (marks.marks.find((m) => m.id === noted.id) ?? noted);
  const button = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLDivElement>(null);
  /** The focus goes back to the button only from the field, not from elsewhere. */
  const close = () => {
    const hadFocus = field.current?.contains(document.activeElement);
    flushSync(() => setNoted(null));
    if (hadFocus) button.current?.focus();
  };
  return (
    <>
      <MarkButton marks={marks} ref={button} />
      {mark ? (
        <div ref={field} className="basis-full text-left">
          <EditInPlace
            key={mark.id}
            startOpen
            multiline
            value={mark.note ?? ""}
            label={t("noteField")}
            pressLabel={t("noteField")}
            maxLength={maxMarkNote}
            save={(note) => marks.actions.edit({ ...mark, note: note || null })}
            onClose={close}
          />
        </div>
      ) : (
        justSet && (
          <Button
            variant="glass"
            onClick={() => setNoted(justSet)}
            className="max-w-full rounded-full"
          >
            <span className="truncate">{justSet.note ?? t("noteField")}</span>
          </Button>
        )
      )}
    </>
  );
}
