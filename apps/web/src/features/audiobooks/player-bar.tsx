import { chapterAt, clock, sleepMinutesLeft, todayIso } from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  Captions,
  ChevronDown,
  Moon,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  TextSearch,
  X,
} from "lucide-react";
import { Popover, Slider } from "radix-ui";
import { type ComponentProps, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { Dialog, DialogContent } from "../../components/ui/dialog";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { BookCover } from "../books/book-cover";
import { NoteDialog } from "../marks/note-dialog";
import { DateDialog } from "../reading/date-dialog";
import { myReadingQuery } from "../reading/queries";
import { StartBar } from "../reading/start-bar";
import { LineSearchDialog } from "../transcripts/line-search-dialog";
import { transcriptQuery } from "../transcripts/queries";
import { ReadAlong } from "../transcripts/read-along";
import { ChapterList, useChapterName } from "./chapter-list";
import { usePlayer, usePlayerSettings, usePlayerTime } from "./player";
import { MarkButton, type PlayerMarks, usePlayerMarks } from "./player-marks";
import { seekKeyTarget } from "./seek-keys";
import { SleepCard } from "./sleep-card";
import { SpeedControl } from "./speed-control";
import type { PlayerBook } from "./tracking";

const iconButton =
  "flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-ink hover:bg-sidebar md:size-10";

function useNow() {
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

function Cover({ book, size }: { book: PlayerBook; size: "spine" | "page" }) {
  return (
    <BookCover
      id={book.id}
      title={book.title}
      authors={book.authors}
      imageUrl={book.coverUrl}
      size={size}
    />
  );
}

function PlayPause({ className }: { className?: string }) {
  const { t } = useTranslation("audiobooks");
  const { isPlaying, toggle } = usePlayer();
  const Icon = isPlaying ? Pause : Play;
  return (
    <button
      type="button"
      aria-label={isPlaying ? t("player.pause") : t("player.play")}
      title={isPlaying ? t("player.pauseShortcut") : t("player.playShortcut")}
      onClick={toggle}
      className={cn(
        "flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-accent text-on-accent hover:bg-accent-hover",
        className,
      )}
    >
      <Icon aria-hidden size={20} fill="currentColor" />
    </button>
  );
}

function Skips() {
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
        className={iconButton}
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
        className={iconButton}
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
function Scrubber({
  marks,
  className,
}: {
  marks: PlayerMarks;
  className?: string;
}) {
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
    <div className={cn("flex min-w-0 items-center gap-3", className)}>
      <span className="w-14 text-right text-ink-muted text-xs tabular-nums">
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
        className="relative flex h-6 min-w-24 flex-1 touch-none select-none items-center"
      >
        <Slider.Track className="relative h-1 grow rounded-full bg-border">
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
      <span className="w-14 text-ink-muted text-xs tabular-nums">
        −{clock(max - value)}
      </span>
    </div>
  );
}

function SpeedMenu() {
  const { t } = useTranslation("audiobooks");
  const format = useFormat();
  const {
    settings: { rate },
  } = usePlayerSettings();
  const label = `${format.number(rate)}×`;
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <Button
          variant="ghost"
          aria-label={t("player.speed")}
          className="px-2.5 tabular-nums"
        >
          {label}
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          aria-label={t("player.speed")}
          sideOffset={6}
          collisionPadding={8}
          className="z-50 w-72 rounded-xl border border-border bg-surface p-3 shadow-lg"
        >
          <p className="text-center font-semibold text-2xl tabular-nums">
            {label}
          </p>
          <SpeedControl />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** The minutes left of a timer; follows the clock while one runs. */
function useSleepLeft(until: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until === null) return;
    setNow(Date.now());
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [until]);
  return until === null ? 0 : sleepMinutesLeft(until, now);
}

function SleepMenu() {
  const { t } = useTranslation("audiobooks");
  const format = useFormat();
  const { sleep } = usePlayer();
  const [open, setOpen] = useState(false);
  const minutes = useSleepLeft(sleep?.kind === "time" ? sleep.until : null);
  const left = format.length(minutes * 60_000);
  const status = !sleep
    ? null
    : sleep.kind === "chapter"
      ? t("player.sleepOnChapter")
      : t("player.sleepOn", { time: left });
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <Button
          variant="ghost"
          aria-label={status ?? t("player.sleep")}
          title={t("player.sleep")}
          className="gap-1.5 px-2.5 tabular-nums"
        >
          <Moon aria-hidden size={18} fill={sleep ? "currentColor" : "none"} />
          {sleep?.kind === "time" && <span className="text-xs">{left}</span>}
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          aria-label={t("player.sleep")}
          sideOffset={6}
          collisionPadding={8}
          className="z-50 w-80 rounded-xl border border-border bg-surface p-4 shadow-lg"
        >
          <SleepCard onDone={() => setOpen(false)} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function CloseButton({ withText = false }: { withText?: boolean }) {
  const { t } = useTranslation("audiobooks");
  const { close } = usePlayer();
  if (withText) {
    return (
      <Button variant="ghost" onClick={() => void close()} className="px-2.5">
        {t("player.close")}
      </Button>
    );
  }
  return (
    <button
      type="button"
      aria-label={t("player.close")}
      onClick={() => void close()}
      className={iconButton}
    >
      <X aria-hidden size={20} />
    </button>
  );
}

function useTranscript() {
  const { playing } = usePlayer();
  const { data } = useQuery({
    ...transcriptQuery(playing?.fileId ?? ""),
    enabled: playing !== null,
  });
  return data?.transcript ?? null;
}

/** Only for an audiobook with a transcript. */
function LineSearchButton({ iconOnly = false }: { iconOnly?: boolean }) {
  const { t } = useTranslation("transcripts");
  const { playing } = usePlayer();
  const [open, setOpen] = useState(false);
  const transcript = useTranscript();
  if (!playing || !transcript) return null;
  return (
    <>
      <Button
        variant="ghost"
        aria-label={iconOnly ? t("search") : undefined}
        title={iconOnly ? t("search") : undefined}
        onClick={() => setOpen(true)}
        className="gap-1.5 px-2.5"
      >
        <TextSearch aria-hidden size={18} />
        {!iconOnly && t("search")}
      </Button>
      {open && (
        <LineSearchDialog
          scope={{ fileId: playing.fileId }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

/** What the bar says instead of the scrubber when the audio cannot play or has ended. */
function Status({ className }: { className?: string }) {
  const { t } = useTranslation("audiobooks");
  const { failed, book } = usePlayer();
  const now = useNow();
  const { data: reading } = useQuery({
    ...myReadingQuery(book?.id ?? ""),
    enabled: book !== null,
  });
  if (now?.ended) {
    return (
      <div className={cn("flex flex-wrap items-center gap-3", className)}>
        <p className="text-sm">{t("player.ended")}</p>
        <DateDialog
          bookId={now.book.id}
          kind="finish"
          value={todayIso()}
          trigger={<Button className="h-9">{t("player.finish")}</Button>}
          // Unknown until the status has loaded: no toast rather than an
          // Undo that guesses the status from before.
          confirm={
            reading && { book: now.book, before: reading.current ?? null }
          }
        />
      </div>
    );
  }
  if (!failed) return null;
  return (
    <p role="alert" className={cn("text-danger text-sm", className)}>
      {t("player.failed")}
    </p>
  );
}

/** After a jump to a bookmark, until the next move. */
function BackToPlace({ className }: { className?: string }) {
  const { t } = useTranslation("marks");
  const { backTo, seek } = usePlayer();
  if (backTo === null) return null;
  return (
    <div className={cn("flex", className)}>
      <Button variant="secondary" onClick={() => seek(backTo)} className="h-8">
        {t("backToPlace")}
      </Button>
    </div>
  );
}

/** The text above the computer's controls. */
function ReadAlongPanel({
  id,
  title,
  onClose,
  ...transcript
}: {
  id: string;
  title: string;
  onClose: (byKeyboard: boolean) => void;
} & Omit<ComponentProps<typeof ReadAlong>, "className">) {
  const { t } = useTranslation("transcripts");
  return (
    <section
      id={id}
      aria-label={t("readAlong.action")}
      data-read-along
      onKeyDown={(event) => event.key === "Escape" && onClose(true)}
      className="hidden h-read-along border-border border-b px-3 pt-2 md:block"
    >
      <div className="mx-auto flex h-full max-w-[720px] flex-col">
        <div className="flex items-center justify-between gap-3 pl-[15px]">
          <h2 className="truncate font-semibold font-serif text-[17px]">
            {title}
          </h2>
          <button
            type="button"
            aria-label={t("readAlong.close")}
            onClick={(event) => onClose(event.detail === 0)}
            className={iconButton}
          >
            <X aria-hidden size={20} />
          </button>
        </div>
        <ReadAlong {...transcript} className="flex-1" />
      </div>
    </section>
  );
}

function DesktopBar({ marks }: { marks: PlayerMarks }) {
  const { t } = useTranslation(["audiobooks", "transcripts"]);
  const { playing } = usePlayer();
  const now = useNow();
  const transcript = useTranscript();
  /** The transcript that is open, by its age: one made later does not open by itself. */
  const [openTranscript, setOpenTranscript] = useState<number | null>(null);
  const readButton = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  if (!now || !playing) return null;
  const { book } = now;
  const isReading =
    transcript !== null && openTranscript === transcript.createdAt;
  const bar = (
    <div className="hidden flex-wrap items-center gap-x-4 gap-y-1 px-6 py-3 md:flex">
      <Link
        to="/books/$bookId"
        params={{ bookId: book.id }}
        aria-label={t("player.openBook")}
        className="shrink-0"
      >
        <Cover book={book} size="spine" />
      </Link>
      <div
        className={cn(
          "flex flex-1 flex-col xl:flex-none",
          // The transcript's buttons take their room from the title, not the scrubber.
          transcript ? "min-w-32 xl:w-40 2xl:w-56" : "min-w-40 xl:w-56",
        )}
      >
        <span className="truncate font-semibold text-sm">{book.title}</span>
        <span className="truncate text-ink-muted text-xs">
          <span>{now.name}</span>
          {book.authors.length > 0 && ` · ${book.authors.join(", ")}`}
        </span>
      </div>
      <div className="relative flex shrink-0 items-center gap-1">
        <Skips />
      </div>
      <div className="order-first flex min-w-0 basis-full flex-col justify-center xl:order-none xl:flex-1 xl:basis-0">
        <Scrubber marks={marks} />
        <Status className="justify-center" />
        <BackToPlace className="justify-center" />
      </div>
      {/* With the transcript's two buttons the row is full. */}
      <div
        className={transcript ? "flex shrink-0 items-center gap-1" : "contents"}
      >
        <MarkButton marks={marks} />
        <SpeedMenu />
        <SleepMenu />
        <ChapterList marks={marks} />
        {transcript && (
          <Button
            ref={readButton}
            variant="ghost"
            aria-label={t("transcripts:readAlong.action")}
            title={t("transcripts:readAlong.action")}
            aria-expanded={isReading}
            aria-controls={isReading ? panelId : undefined}
            onClick={() =>
              setOpenTranscript(isReading ? null : transcript.createdAt)
            }
            className="gap-1.5 px-2.5 aria-expanded:bg-accent-tint"
          >
            <Captions aria-hidden size={18} />
            <span className="hidden 2xl:inline">
              {t("transcripts:readAlong.action")}
            </span>
          </Button>
        )}
        <LineSearchButton iconOnly />
        <CloseButton />
      </div>
    </div>
  );
  return (
    <>
      {isReading && (
        <ReadAlongPanel
          id={panelId}
          title={`${book.title} · ${now.name}`}
          fileId={playing.fileId}
          createdAt={transcript.createdAt}
          inBrowser={transcript.inBrowser}
          onClose={(byKeyboard) => {
            setOpenTranscript(null);
            // After a click, Space would open the text again instead of pausing.
            if (byKeyboard) readButton.current?.focus();
          }}
        />
      )}
      {bar}
    </>
  );
}

function CompactBar({ marks }: { marks: PlayerMarks }) {
  const { t } = useTranslation(["audiobooks", "common", "transcripts"]);
  const { playing } = usePlayer();
  const [expanded, setExpanded] = useState(false);
  const now = useNow();
  const transcript = useTranscript();
  const [openTranscript, setOpenTranscript] = useState<number | null>(null);
  if (!now || !playing) return null;
  const { book } = now;
  const isReading =
    transcript !== null && openTranscript === transcript.createdAt;
  return (
    <div className="flex flex-wrap items-center gap-3 px-3 py-2 md:hidden">
      <button
        type="button"
        aria-label={t("player.expand")}
        onClick={() => setExpanded(true)}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
      >
        <Cover book={book} size="spine" />
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-semibold text-sm">{now.name}</span>
          <span className="truncate text-ink-muted text-xs">{book.title}</span>
        </span>
      </button>
      <PlayPause />
      {now.ended && <Status className="basis-full" />}
      <Dialog open={expanded} onOpenChange={setExpanded}>
        <DialogContent
          title={book.title}
          layout="sheet"
          className={isReading ? "h-dvh" : undefined}
        >
          <div
            className={cn(
              "flex flex-col items-center gap-4",
              isReading && "grow",
            )}
          >
            <ListeningStartBar />
            {isReading ? (
              <ReadAlong
                fileId={playing.fileId}
                createdAt={transcript.createdAt}
                inBrowser={transcript.inBrowser}
                className="min-h-56 w-full shrink-0 grow basis-0"
              />
            ) : (
              <Cover book={book} size="page" />
            )}
            <p className="font-semibold text-base">{now.name}</p>
            <Scrubber marks={marks} className="w-full" />
            <Status />
            <BackToPlace />
            <div className="relative flex items-center gap-4">
              <Skips />
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <SpeedMenu />
              <SleepMenu />
              <MarkButton marks={marks} />
              <ChapterList marks={marks} />
              {transcript && (
                <Button
                  variant="ghost"
                  aria-pressed={isReading}
                  onClick={() =>
                    setOpenTranscript(isReading ? null : transcript.createdAt)
                  }
                  className="gap-1.5 px-2.5 aria-pressed:bg-accent-tint"
                >
                  <Captions aria-hidden size={18} />
                  {t("transcripts:readAlong.action")}
                </Button>
              )}
              <LineSearchButton />
            </div>
            <div className="flex w-full flex-wrap items-center justify-between gap-x-4">
              <Link
                to="/books/$bookId"
                params={{ bookId: book.id }}
                onClick={() => setExpanded(false)}
                className="flex items-center gap-1 text-sm"
              >
                <ChevronDown aria-hidden size={16} className="-rotate-90" />
                {t("player.openBook")}
              </Link>
              <CloseButton withText />
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ListeningStartBar({ className }: { className?: string }) {
  const { t } = useTranslation("audiobooks");
  const { book } = usePlayer();
  if (!book) return null;
  return (
    <StartBar
      bookId={book.id}
      question={t("player.askListening")}
      confirmLabel={t("player.yesTrack")}
      dismissLabel={t("player.justLooking")}
      className={className}
    />
  );
}

/** The bar fixed at the bottom of every signed-in page while an audiobook is open. */
export function PlayerBar() {
  const { t } = useTranslation("audiobooks");
  const { playing } = usePlayer();
  const marks = usePlayerMarks();
  if (!playing) return null;
  return (
    <section
      aria-label={t("player.region")}
      className="fixed inset-x-0 bottom-[calc(51px+max(env(safe-area-inset-bottom),8px))] z-20 border-border border-t bg-surface md:bottom-0 md:left-[232px]"
    >
      <ListeningStartBar className="my-2 w-[calc(100%-1.5rem)]" />
      <DesktopBar key={`bar ${playing.fileId}`} marks={marks} />
      <CompactBar key={`sheet ${playing.fileId}`} marks={marks} />
      <NoteDialog
        mark={marks.noted}
        onClose={() => marks.setNoted(null)}
        onSave={(mark) => void marks.actions.edit(mark)}
      />
    </section>
  );
}
