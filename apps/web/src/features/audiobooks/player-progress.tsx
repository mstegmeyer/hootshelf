import { chapterAt, clock } from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import { Pause, Play, RotateCcw, RotateCw } from "lucide-react";
import { Slider } from "radix-ui";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { useToast } from "../../components/ui/toast";
import { cn } from "../../lib/cn";
import { useErrorMessage } from "../../lib/use-error-message";
import { useEditRead } from "../finish/finish-provider";
import { myReadingQuery } from "../reading/queries";
import { useFinish } from "../reading/use-finish";
import { useChapterName } from "./chapter-list";
import { usePlayer, usePlayerSettings, usePlayerTime } from "./player";
import type { PlayerMarks } from "./player-marks";
import { seekKeyTarget } from "./seek-keys";

export const iconButton =
  "flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-ink hover:bg-raised md:size-10 touch:size-11";

/** The playing book and the chapter at this moment. */
export function useNow() {
  const { line, book } = usePlayer();
  const time = usePlayerTime();
  const chapterName = useChapterName();
  if (!line || !book) return null;
  const chapter = chapterAt(line, time);
  return {
    book,
    chapter,
    name: chapterName(chapter),
    ended: time >= line.duration,
  };
}

function PlayPause() {
  const { t } = useTranslation("audiobooks");
  const { isPlaying, toggle } = usePlayer();
  const Icon = isPlaying ? Pause : Play;
  return (
    <button
      type="button"
      aria-label={isPlaying ? t("player.pause") : t("player.play")}
      title={isPlaying ? t("player.pauseShortcut") : t("player.playShortcut")}
      onClick={toggle}
      className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-accent text-on-accent hover:bg-accent-hover"
    >
      <Icon aria-hidden size={20} fill="currentColor" />
    </button>
  );
}

/** Back, play and on. `skipClassName` is for the two beside play. */
export function Transport({ skipClassName }: { skipClassName?: string }) {
  const { t } = useTranslation("audiobooks");
  const { skipBack, skipForward } = usePlayer();
  const { settings } = usePlayerSettings();
  return (
    <>
      <button
        type="button"
        aria-label={t("player.back", { count: settings.skipBack })}
        title={t("player.backShortcut", { count: settings.skipBack })}
        onClick={skipBack}
        className={cn(iconButton, "relative", skipClassName)}
      >
        <RotateCcw aria-hidden size={20} />
        <span aria-hidden className="absolute font-semibold text-[8px]">
          {settings.skipBack}
        </span>
      </button>
      <PlayPause />
      <button
        type="button"
        aria-label={t("player.forward", { count: settings.skipForward })}
        title={t("player.forwardShortcut", { count: settings.skipForward })}
        onClick={skipForward}
        className={cn(iconButton, "relative", skipClassName)}
      >
        <RotateCw aria-hidden size={20} />
        <span aria-hidden className="absolute font-semibold text-[8px]">
          {settings.skipForward}
        </span>
      </button>
    </>
  );
}

/** The scrubber over the current chapter, with the time into it and what is left. */
function Scrubber({ marks }: { marks: PlayerMarks }) {
  const { t } = useTranslation("audiobooks");
  const { seek, save } = usePlayer();
  const time = usePlayerTime();
  const now = useNow();
  if (!now) return null;
  const { start, end } = now.chapter;
  const max = Math.max(end, start + 1);
  const value = Math.min(Math.max(time, start), max);
  // Steps of about a second that end exactly at the chapter's end.
  const step = (max - start) / Math.max(1, Math.round((max - start) / 1000));

  return (
    <div className="flex min-w-0 items-center gap-2 md:gap-3">
      <span className="min-w-10 text-right text-ink-muted text-xs tabular-nums md:w-14">
        {clock(value - start)}
      </span>
      <Slider.Root
        min={start}
        max={max}
        step={step}
        value={[value]}
        onKeyDown={(event) => {
          const target = seekKeyTarget(event.key, value, { start, end: max });
          if (target === null) return;
          event.preventDefault();
          seek(target);
        }}
        onValueChange={([next]) => seek(next ?? start, { save: false })}
        onValueCommit={save}
        className="relative flex h-6 min-w-[min(6rem,25vw)] flex-1 touch-none select-none items-center"
      >
        <Slider.Track className="relative h-1 grow rounded-full bg-(--track,var(--color-border))">
          <Slider.Range className="absolute h-full rounded-full bg-accent" />
          {marks.marks.map(
            (mark) =>
              mark.found &&
              mark.time !== null &&
              mark.time >= start &&
              mark.time < max && (
                <span
                  key={mark.id}
                  aria-hidden
                  data-testid="bookmark-tick"
                  className="-translate-x-1/2 -top-1 absolute h-3 w-0.5 rounded-full bg-ink"
                  style={{
                    left: `${((mark.time - start) / (max - start)) * 100}%`,
                  }}
                />
              ),
          )}
        </Slider.Track>
        <Slider.Thumb
          aria-label={t("player.position")}
          aria-valuetext={clock(value - start)}
          className="block size-4 cursor-pointer rounded-full bg-accent shadow focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
        />
      </Slider.Root>
      <span className="min-w-10 text-ink-muted text-xs tabular-nums md:w-14">
        −{clock(max - value)}
      </span>
    </div>
  );
}

function FinishBook() {
  const { t } = useTranslation("audiobooks");
  const { book } = usePlayer();
  const finish = useFinish();
  const { edit, opening } = useEditRead();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const { data: reading } = useQuery({
    ...myReadingQuery(book?.id ?? ""),
    enabled: book !== null,
  });
  if (!book) return null;
  return (
    <Button
      className="h-auto min-h-9 min-w-0"
      pending={finish.isPending || opening !== undefined}
      onClick={() => {
        const current = reading?.current;
        // One that is read already keeps its day, which the window changes.
        if (current?.status === "read") {
          edit({ book, readingId: current.id });
          return;
        }
        finish.mutate(
          // Unknown until the status has loaded: nothing is offered back.
          { book, before: reading && (current ?? null) },
          {
            onError: (error) =>
              toast({ message: errorMessage(error), tone: "error" }),
          },
        );
      }}
    >
      {t("player.finishTitle", { title: book.title })}
    </Button>
  );
}

/** After a jump to a bookmark or a line, until the next move. */
export function BackToPlace() {
  const { t } = useTranslation("marks");
  const { backTo, seek } = usePlayer();
  if (backTo === null) return null;
  return (
    <Button variant="glass" size="small" onClick={() => seek(backTo)}>
      {t("backToPlace")}
    </Button>
  );
}

/**
 * The edge with its times, and in its place what there is to say when the audio
 * has ended or cannot play.
 */
export function Progress({
  marks,
  className,
}: {
  marks: PlayerMarks;
  className?: string;
}) {
  const { t } = useTranslation("audiobooks");
  const { failed } = usePlayer();
  const now = useNow();
  return (
    <div className={cn("flex min-w-0 flex-col justify-center", className)}>
      <Scrubber marks={marks} />
      {now?.ended ? (
        <div className="flex flex-wrap items-center justify-center gap-3">
          <p className="text-sm">{t("player.ended")}</p>
          <FinishBook />
        </div>
      ) : (
        failed && (
          <p role="alert" className="text-center text-danger text-sm">
            {t("player.failed")}
          </p>
        )
      )}
    </div>
  );
}
