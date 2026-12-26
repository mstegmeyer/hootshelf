import {
  askForMoreMs,
  type ChapterLines,
  isNearTranscriptEnd,
  linesByChapter,
  spokenLineAt,
  spokenLinePlace,
} from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import type { FocusEvent, KeyboardEvent, MouseEvent, UIEvent } from "react";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/cn";
import { useChapterName } from "../audiobooks/chapter-list";
import { usePlayer, usePlayerTime } from "../audiobooks/player";
import { transcriptLinesQuery, transcriptQuery } from "./queries";

type Line = { start: number; end: number; text: string };
const noLines: Line[] = [];

const lineIndex = (element: HTMLElement) => Number(element.dataset.line);

/**
 * The transcript of the audiobook that is open in the player. The line being
 * spoken is marked and kept in view, until the person scrolls by hand and again
 * after the next move to another place.
 */
export function ReadAlong({
  fileId,
  createdAt,
  inBrowser,
  className,
}: {
  fileId: string;
  /** The transcript's. */
  createdAt: number;
  /** Whether it was made here and not uploaded. */
  inBrowser: boolean;
  className?: string;
}) {
  const { t } = useTranslation("transcripts");
  const { book, line: timeline, openAt, moves } = usePlayer();
  const time = usePlayerTime();
  const chapterName = useChapterName();
  const { data, error, refetch } = useQuery(
    transcriptLinesQuery(fileId, createdAt),
  );
  const lines = data?.lines ?? noLines;
  const until = data?.until ?? null;
  const isPastEnd = until !== null && time >= until;
  const isNearEnd = isNearTranscriptEnd(until, time);
  const { data: latest } = useQuery({
    ...transcriptQuery(fileId),
    refetchInterval: isNearEnd && askForMoreMs,
  });
  const latestEnd = latest?.transcript?.until ?? Number.POSITIVE_INFINITY;
  // Someone who listens far ahead of it needs the new lines only once they get there.
  const hasMore =
    until !== null &&
    isNearEnd &&
    latest?.transcript &&
    latestEnd > Math.max(until, time);
  useEffect(() => {
    if (!hasMore) return;
    void refetch();
    const again = setInterval(() => void refetch(), askForMoreMs);
    return () => clearInterval(again);
  }, [hasMore, refetch]);
  const chapters = timeline?.chapters;
  const parts = useMemo(
    () => linesByChapter(lines, chapters ?? []),
    [lines, chapters],
  );

  const current = isPastEnd ? -1 : spokenLineAt(lines, time);
  const place = isPastEnd ? lines.length - 1 : Math.max(current, 0);
  const [focused, setFocused] = useState<number | null>(null);
  const tabStop = Math.min(focused ?? place, lines.length - 1);

  const scroller = useRef<HTMLDivElement>(null);
  const [scrolledAfterMove, setScrolledAfterMove] = useState<number | null>(
    null,
  );
  const isFollowing = scrolledAfterMove !== moves;
  // Not `moves` itself, or every line would be drawn again after a move.
  const move = useRef(moves);
  move.current = moves;
  /** Where the text goes by itself, and between which places it may be until it is there. */
  const way = useRef({ from: 0, to: 0, goal: 0 });

  const showPlace = useCallback((isResized = false) => {
    const box = scroller.current;
    if (!box) return;
    const spoken = box.querySelector<HTMLElement>("[aria-current], [data-end]");
    const wanted = spoken
      ? spoken.offsetTop - box.clientHeight * spokenLinePlace
      : 0;
    const lowest = box.scrollHeight - box.clientHeight;
    const top = Math.max(0, Math.min(wanted, lowest));
    const isFar = Math.abs(top - box.scrollTop) > box.clientHeight;
    // A new goal does not stop at once what still glides to the one before.
    const { from, to, goal } = way.current;
    const places = [box.scrollTop, top, ...(from < to ? [goal] : [])];
    way.current = {
      from: Math.min(...places),
      to: Math.max(...places),
      goal: top,
    };
    box.scrollTo({ top, behavior: isFar || isResized ? "instant" : "auto" });
  }, []);

  /**
   * Any other scrolling is the person's. Seen by where the text goes, since
   * the browser's own search and its keys tell nobody what they do.
   */
  const onScroll = (event: UIEvent<HTMLElement>) => {
    const { from, to, goal } = way.current;
    const top = event.currentTarget.scrollTop;
    if (Math.abs(top - goal) < 2) way.current = { from: goal, to: goal, goal };
    else if (top < from - 2 || top > to + 2) setScrolledAfterMove(moves);
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: what is shown changes with the lines and the place in them
  useLayoutEffect(() => {
    if (isFollowing) showPlace();
  }, [isFollowing, showPlace, parts, current, isPastEnd]);

  const following = useRef(isFollowing);
  following.current = isFollowing;
  useEffect(() => {
    if (!scroller.current) return;
    const observer = new ResizeObserver(() => {
      if (following.current) showPlace(true);
    });
    observer.observe(scroller.current);
    return () => observer.disconnect();
  }, [showPlace]);

  const focusLine = useCallback((index: number, options?: FocusOptions) => {
    scroller.current
      ?.querySelector<HTMLElement>(`[data-line="${index}"]`)
      ?.focus(options);
  }, []);

  const playLine = useCallback(
    (event: MouseEvent<HTMLElement>) => {
      const line = lines[lineIndex(event.currentTarget)];
      if (!line || !book) return;
      void openAt(book, fileId, line.start, 0);
    },
    [lines, book, fileId, openAt],
  );

  const onLineFocus = useCallback((event: FocusEvent<HTMLElement>) => {
    setFocused(lineIndex(event.currentTarget));
  }, []);

  const onLineKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const step =
        event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
      if (step === 0) return;
      event.preventDefault();
      setScrolledAfterMove(move.current);
      focusLine(lineIndex(event.currentTarget) + step);
    },
    [focusLine],
  );

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <p className="border-border border-b px-[15px] pb-2 text-ink-muted text-xs">
        {inBrowser ? t("readAlong.note") : t("readAlong.noteUploaded")}
      </p>
      {error && !data && (
        <QueryError error={error} onRetry={() => void refetch()} />
      )}
      <div className="relative flex min-h-0 flex-1 flex-col">
        {/* biome-ignore lint/a11y/noStaticElementInteractions: only notices that the person scrolls */}
        <div
          ref={scroller}
          aria-busy={!data && !error}
          onScroll={onScroll}
          onBlur={(event) => {
            // Still the active element when only the window lost the focus.
            if (document.activeElement !== event.target) setFocused(null);
          }}
          className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain pb-16 motion-safe:scroll-smooth"
        >
          {parts.map(({ chapter, first, lines: spoken }) => (
            <Part
              key={first}
              title={
                chapter === null
                  ? null
                  : chapterName({
                      index: chapter,
                      title: chapters?.[chapter]?.title ?? "",
                    })
              }
              first={first}
              lines={spoken}
              current={within(current, first, spoken)}
              tabStop={within(tabStop, first, spoken)}
              onPlay={playLine}
              onFocus={onLineFocus}
              onKeyDown={onLineKeyDown}
            />
          ))}
          {until !== null && (
            <p
              data-end={isPastEnd || undefined}
              className="mx-3 mt-3 border-control border-t border-dashed pt-3 text-center text-ink-muted text-sm"
            >
              {t("readAlong.end")}
            </p>
          )}
        </div>
        {!isFollowing && lines.length > 0 && (
          <Button
            onClick={(event) => {
              // The button goes away. Only the keyboard needs a new place:
              // after a click, Space should still pause the audio.
              if (event.detail === 0) focusLine(place, { preventScroll: true });
              setScrolledAfterMove(null);
            }}
            className="absolute bottom-2.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full shadow-lg"
          >
            {t("readAlong.back")}
          </Button>
        )}
      </div>
    </div>
  );
}

/** After a click on a line, Space pauses the audio instead of pressing the line or what was clicked before. */
function freeSpaceKey(event: MouseEvent) {
  event.preventDefault();
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
}

const within = (index: number, first: number, lines: Line[]) =>
  index >= first && index < first + lines.length ? index : null;

/** The lines of one chapter. Kept as it is while others are spoken. */
const Part = memo(function Part({
  title,
  first,
  lines,
  current,
  tabStop,
  onPlay,
  onFocus,
  onKeyDown,
}: Pick<ChapterLines<Line>, "first" | "lines"> & {
  title: string | null;
  current: number | null;
  /** The one line that Tab reaches; the arrow keys go on from it. */
  tabStop: number | null;
  onPlay: (event: MouseEvent<HTMLElement>) => void;
  onFocus: (event: FocusEvent<HTMLElement>) => void;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
}) {
  return (
    <>
      {title !== null && (
        <h3 className="px-[15px] pt-4 pb-2 font-semibold font-serif text-base first:pt-1">
          {title}
        </h3>
      )}
      {lines.map(({ text }, i) => {
        const index = first + i;
        return (
          <button
            key={index}
            type="button"
            data-line={index}
            aria-current={index === current ? "true" : undefined}
            tabIndex={index === tabStop ? 0 : -1}
            onClick={onPlay}
            onFocus={onFocus}
            onKeyDown={onKeyDown}
            onMouseDown={freeSpaceKey}
            className="block min-h-11 w-full cursor-pointer rounded-lg border-transparent border-l-[3px] px-3 py-2 text-left text-base text-ink-nav leading-relaxed [overflow-wrap:anywhere] hover:bg-sidebar focus-visible:outline-2 focus-visible:outline-accent focus-visible:-outline-offset-2 aria-[current]:border-accent aria-[current]:bg-accent-tint aria-[current]:text-ink"
          >
            {text}
          </button>
        );
      })}
    </>
  );
});
