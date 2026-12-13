import { List } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTrigger,
} from "../../components/ui/dialog";
import { cn } from "../../lib/cn";
import { clock } from "../../lib/duration";
import { usePlayer, usePlayerTime } from "./player";
import { chapterAt } from "./timeline";

/** The name of a chapter; chapters without one are numbered. */
export function useChapterName() {
  const { t } = useTranslation("audiobooks");
  return (chapter: { index: number; title: string }) =>
    chapter.title || t("player.chapter", { number: chapter.index + 1 });
}

/** The chapters with their lengths; choosing one jumps to it. */
export function ChapterList({ className }: { className?: string }) {
  const { t } = useTranslation(["audiobooks", "common"]);
  const { line, jumpToChapter } = usePlayer();
  const time = usePlayerTime();
  const chapterName = useChapterName();
  const [open, setOpen] = useState(false);
  if (!line || line.chapters.length === 0) return null;
  const current = chapterAt(line, time).index;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" className={cn("gap-1.5 px-2.5", className)}>
          <List aria-hidden size={18} />
          {t("player.chapters")}
        </Button>
      </DialogTrigger>
      <DialogContent
        title={t("player.chapters")}
        closeLabel={t("common:form.cancel")}
        layout="sheet"
      >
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
      </DialogContent>
    </Dialog>
  );
}
