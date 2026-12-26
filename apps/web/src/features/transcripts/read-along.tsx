import {
  type ChapterLines,
  linesByChapter,
  spokenLineAt,
} from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import type { FocusEvent, KeyboardEvent, MouseEvent } from "react";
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
import { transcriptLinesQuery } from "./queries";

/** How close to the end of an unfinished transcript new lines are asked for, and how often. */
const nearEndMs = 120_000;
const askAgainMs = 30_000;

/** Where the followed line stands, as a share of the text's height. */
const placeOfLine = 0.35;

const scrollKeys = new Set(["PageUp", "PageDown", "Home", "End"]);

type Line = { start: number; end: number; text: string };
const noLines: Line[] = [];

const lineIndex = (element: HTMLElement) => Number(element.dataset.line);

/**
 * The transcript of the audiobook that is open in the player. The line being
 * spoken is marked and kept in view until the person scrolls by hand.
 */
export function ReadAlong({
  fileId,
  createdAt,
  className,
}: {
  fileId: string;
  /** The transcript's. */
  createdAt: number;
  className?: string;
}) {
  const { t } = useTranslation("transcripts");
  const { book, line: timeline, openAt } = usePlayer();
  const time = usePlayerTime();
  const chapterName = useChapterName();
  const { data, error, refetch } = useQuery({
    ...transcriptLinesQuery(fileId, createdAt),
    refetchInterval: ({ state }) => {
      const end = state.data?.until ?? null;
      return end !== null && time > end - nearEndMs ? askAgainMs : false;
    },
  });
  const lines = data?.lines ?? noLines;
  const until = data?.until ?? null;
  const chapters = timeline?.chapters;
  const parts = useMemo(
    () => linesByChapter(lines, chapters ?? []),
    [lines, chapters],
  );

  const isPastEnd = until !== null && time >= until;
  const current = isPastEnd ? -1 : spokenLineAt(lines, time);
  const place = isPastEnd ? lines.length - 1 : Math.max(current, 0);
  const [focused, setFocused] = useState<number | null>(null);
  const tabStop = Math.min(focused ?? place, lines.length - 1);

  const scroller = useRef<HTMLDivElement>(null);
  const [isFollowing, setFollowing] = useState(true);
  const stopFollowing = () => setFollowing(false);

  const showPlace = useCallback((isResized = false) => {
    const box = scroller.current;
    if (!box) return;
    const spoken = box.querySelector<HTMLElement>("[aria-current], [data-end]");
    const top = spoken ? spoken.offsetTop - box.clientHeight * placeOfLine : 0;
    const isFar = Math.abs(top - box.scrollTop) > box.clientHeight;
    box.scrollTo({ top, behavior: isFar || isResized ? "instant" : "auto" });
  }, []);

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

  const focusLine = useCallback((index: number) => {
    scroller.current
      ?.querySelector<HTMLElement>(`[data-line="${index}"]`)
      ?.focus();
  }, []);

  const playLine = useCallback(
    (event: MouseEvent<HTMLElement>) => {
      const line = lines[lineIndex(event.currentTarget)];
      if (!line || !book) return;
      setFollowing(true);
      void openAt(book, fileId, line.start, 0);
    },
    [lines, book, fileId, openAt],
  );

  const onLineFocus = useCallback((event: FocusEvent<HTMLElement>) => {
    setFocused(lineIndex(event.currentTarget));
    setFollowing(false);
  }, []);

  const onLineKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (scrollKeys.has(event.key)) setFollowing(false);
      const step =
        event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
      if (step === 0) return;
      event.preventDefault();
      focusLine(lineIndex(event.currentTarget) + step);
    },
    [focusLine],
  );

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <p className="border-border border-b px-[15px] pb-2 text-ink-muted text-xs">
        {t("readAlong.note")}
      </p>
      {error && !data && (
        <QueryError error={error} onRetry={() => void refetch()} />
      )}
      <div className="relative flex min-h-0 flex-1 flex-col">
        {/* biome-ignore lint/a11y/noStaticElementInteractions: only notices that the person scrolls */}
        <div
          ref={scroller}
          aria-busy={!data && !error}
          onWheel={stopFollowing}
          onTouchMove={stopFollowing}
          onPointerDown={(event) => {
            // The scrollbar: everything else in here is on top of the box.
            if (event.target === event.currentTarget) stopFollowing();
          }}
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
              if (event.detail === 0) focusLine(place);
              setFollowing(true);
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
            // A click leaves the focus alone, so that Space still pauses.
            onMouseDown={(event) => event.preventDefault()}
            className="block min-h-11 w-full cursor-pointer rounded-lg border-transparent border-l-[3px] px-3 py-2 text-left text-base text-ink-nav leading-relaxed [overflow-wrap:anywhere] hover:bg-sidebar focus-visible:outline-2 focus-visible:outline-accent focus-visible:-outline-offset-2 aria-[current]:border-accent aria-[current]:bg-accent-tint aria-[current]:text-ink"
          >
            {text}
          </button>
        );
      })}
    </>
  );
});
