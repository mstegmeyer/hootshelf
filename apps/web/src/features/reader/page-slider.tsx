import { type Chapter, certainChapterAt } from "@hootshelf/core";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ReaderPalette } from "./settings";
import { sliderScale } from "./slider-scale";

export function PageSlider({
  value,
  pageCount,
  chapters,
  chapter,
  title,
  palette,
  onJump,
}: {
  value: number;
  pageCount: number | null;
  chapters: Chapter[];
  /** The chapter of the page shown. */
  chapter: string | undefined;
  /** Names a place whose chapter is not certain. */
  title: string;
  palette: ReaderPalette;
  onJump: (value: number) => void;
}) {
  const { t } = useTranslation("reader");
  const input = useRef<HTMLInputElement>(null);
  const [dragged, setDragged] = useState<number | null>(null);
  const scale = sliderScale(pageCount);
  const jump = useRef(onJump);
  jump.current = onJump;

  // React's `onChange` fires all through a drag; the DOM's own `change` only
  // when the thumb is let go, and at once for a key.
  useEffect(() => {
    const element = input.current;
    if (!element) return;
    const letGo = () => {
      setDragged(null);
      jump.current(Number(element.value));
    };
    element.addEventListener("change", letGo);
    return () => element.removeEventListener("change", letGo);
  }, []);

  const shown = dragged ?? value;
  const position = scale.paged
    ? t("pageLine", { page: shown, count: scale.max })
    : t("percent", { percent: shown });
  const at = dragged === null && chapter;
  const name =
    at || certainChapterAt(chapters, scale.fractionOf(shown)) || title;
  const along = ((shown - scale.min) / (scale.max - scale.min || 1)) * 100;

  return (
    <div className="relative h-full min-w-0 flex-1">
      <input
        ref={input}
        type="range"
        min={scale.min}
        max={scale.max}
        step={1}
        value={shown}
        onChange={(event) => setDragged(Number(event.target.value))}
        onBlur={() => setDragged(null)}
        onKeyDown={(event) => {
          const forward = event.key === "ArrowRight" || event.key === "ArrowUp";
          const backward =
            event.key === "ArrowLeft" || event.key === "ArrowDown";
          if (!forward && !backward) return;
          event.preventDefault();
          const moved = shown + (forward ? scale.keyStep : -scale.keyStep);
          const next = Math.min(scale.max, Math.max(scale.min, moved));
          if (next !== shown) onJump(next);
        }}
        aria-label={t("position")}
        aria-valuetext={`${position}, ${name}`}
        className="reader-slider"
        style={{ color: palette.accent }}
      />
      {dragged !== null && (
        <div
          aria-hidden
          className="pointer-events-none absolute bottom-full z-30 mb-1 flex w-max max-w-full flex-col items-center rounded-lg border px-3 py-1.5 shadow-lg"
          style={{
            left: `${along}%`,
            // Keeps the label within the track at both ends.
            transform: `translateX(-${along}%)`,
            backgroundColor: palette.surface,
            borderColor: palette.border,
            color: palette.ink,
          }}
        >
          <span className="max-w-full truncate font-medium">{name}</span>
          <span className="tabular-nums">{position}</span>
        </div>
      )}
    </div>
  );
}
