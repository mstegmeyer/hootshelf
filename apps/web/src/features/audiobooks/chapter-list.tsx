import { chapterAt, clock } from "@hootshelf/core";
import { List } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTrigger,
} from "../../components/ui/dialog";
import { Segmented } from "../../components/ui/segmented";
import { cn } from "../../lib/cn";
import { MarkList } from "../marks/mark-list";
import { usePlayer, usePlayerTime } from "./player";
import type { PlayerMarks } from "./player-marks";

/** The name of a chapter; chapters without one are numbered. */
export function useChapterName() {
  const { t } = useTranslation("audiobooks");
  return (chapter: { index: number; title: string }) =>
    chapter.title || t("player.chapter", { number: chapter.index + 1 });
}

/** The chapters with their lengths and the bookmarks; choosing one jumps to it. */
export function ChapterList({
  marks,
  className,
}: {
  marks: PlayerMarks;
  className?: string;
}) {
  const { t } = useTranslation(["audiobooks", "common", "marks"]);
  const { line, jumpToChapter, jumpToMark } = usePlayer();
  const time = usePlayerTime();
  const chapterName = useChapterName();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"chapters" | "bookmarks">("chapters");
  if (!line) return null;
  const hasChapters = line.chapters.length > 0;
  const shown = hasChapters ? tab : "bookmarks";
  const current = chapterAt(line, time).index;
  const title = hasChapters ? t("player.chapters") : t("marks:bookmarks");

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" className={cn("gap-1.5 px-2.5", className)}>
          <List aria-hidden size={18} />
          {title}
        </Button>
      </DialogTrigger>
      <DialogContent title={title} layout="sheet">
        {hasChapters && (
          <Segmented
            kind="switch"
            label={title}
            items={[
              { value: "chapters", label: t("player.chapters") },
              { value: "bookmarks", label: t("marks:bookmarks") },
            ]}
            value={tab}
            onChange={setTab}
            className="flex shrink-0"
            itemClassName="h-9 flex-1 text-sm"
          />
        )}
        {shown === "chapters" ? (
          <ul className="-mx-2 flex flex-col">
            {line.chapters.map((chapter, index) => {
              const end = line.chapters[index + 1]?.start ?? line.duration;
              return (
                <li key={chapter.start}>
                  <button
                    type="button"
                    aria-current={index === current ? "true" : undefined}
                    onClick={() => {
                      jumpToChapter(index);
                      setOpen(false);
                    }}
                    className={cn(
                      "flex min-h-11 w-full cursor-pointer items-center justify-between gap-4 rounded-lg px-2 text-left text-sm hover:bg-sidebar",
                      index === current && "font-semibold text-accent",
                    )}
                  >
                    <span>{chapterName({ index, title: chapter.title })}</span>
                    <span className="text-ink-muted tabular-nums">
                      {clock(end - chapter.start)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : marks.query.isError && !marks.query.data ? (
          <QueryError
            error={marks.query.error}
            onRetry={() => void marks.query.refetch()}
          />
        ) : marks.marks.length === 0 ? (
          <div className="flex flex-col gap-1 py-4 text-center">
            <p className="font-semibold text-sm">{t("marks:empty")}</p>
            <p className="text-ink-muted text-sm">
              {t("marks:emptyListening")}
            </p>
          </div>
        ) : (
          <MarkList
            marks={marks.marks}
            pageCount={null}
            onJump={(mark) => {
              const at = mark.time;
              if (at === null) return;
              return () => {
                jumpToMark(at);
                setOpen(false);
              };
            }}
            onEdit={marks.setNoted}
            onRemove={marks.actions.remove}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
