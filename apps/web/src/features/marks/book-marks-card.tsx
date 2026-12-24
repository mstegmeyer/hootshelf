import { marksMarkdown } from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Download } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { Dialog, DialogContent } from "../../components/ui/dialog";
import { useFormat } from "../../lib/format";
import { usePlayer } from "../audiobooks/player";
import { audiobookOf } from "../audiobooks/queries";
import type { BookDetail } from "../books/queries";
import { readableEpubOf } from "../reader/queries";
import { saveText } from "./export";
import { MarkList } from "./mark-list";
import type { Mark } from "./marks";
import { NoteDialog } from "./note-dialog";
import { marksQuery } from "./queries";
import { useMarkActions } from "./use-mark-actions";

/**
 * Your bookmarks and highlights in this book, on its page; nothing while there
 * are none.
 */
export function BookMarksCard({ book }: { book: BookDetail }) {
  const { t } = useTranslation("marks");
  const format = useFormat();
  const navigate = useNavigate();
  const player = usePlayer();
  const { data: marks = [] } = useQuery(marksQuery(book.id));
  const [open, setOpen] = useState(false);
  const [noted, setNoted] = useState<Mark | null>(null);
  const actions = useMarkActions(setNoted);
  if (marks.length === 0) return null;

  const epub = readableEpubOf(book);
  const audio = audiobookOf(book);
  const has = (format: Mark["format"]) =>
    book.files.some((file) => file.format === format);
  const gone = marks.filter((mark) => !has(mark.format));
  const highlights = marks.filter((mark) => mark.kind === "highlight").length;
  const bookmarks = marks.length - highlights;
  const title = highlights > 0 ? t("yoursAll") : t("yours");
  const counted = [
    bookmarks > 0 &&
      t("count", { count: bookmarks, formatted: format.number(bookmarks) }),
    highlights > 0 &&
      t("highlightCount", {
        count: highlights,
        formatted: format.number(highlights),
      }),
  ]
    .filter(Boolean)
    .join(" · ");
  const markdown = marksMarkdown({
    title: book.title,
    authors: book.authors,
    pageCount: book.pageCount,
    marks,
    labels: {
      earlier: t("earlier"),
      page: (page) => t("page", { page }),
      colours: {
        yellow: t("yellow"),
        green: t("green"),
        blue: t("blue"),
        pink: t("pink"),
      },
    },
  });

  const jumpTo = (mark: Mark) => {
    if (mark.format === "epub" && epub) {
      return () => {
        setOpen(false);
        void navigate({
          to: "/read/$fileId",
          params: { fileId: epub.id },
          search: { mark: mark.id },
        });
      };
    }
    const at = mark.time;
    if (mark.format === "audio" && audio && at !== null) {
      return () => {
        setOpen(false);
        void player.open(book, audio.id).then(() => player.jumpToMark(at));
      };
    }
  };

  return (
    <section
      aria-labelledby="marks-title"
      className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 md:p-5"
    >
      <h2
        id="marks-title"
        className="font-semibold text-ink-muted text-xs uppercase leading-[18px] tracking-[0.06em] md:leading-4"
      >
        {title}
      </h2>
      <p className="text-sm">{counted}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" onClick={() => setOpen(true)}>
          {t("show")}
        </Button>
        {markdown !== null && (
          <Button
            variant="ghost"
            className="px-2 text-accent"
            onClick={() =>
              saveText(t("exportName", { title: book.title }), markdown)
            }
          >
            <Download aria-hidden size={16} />
            {t("exportMarkdown")}
          </Button>
        )}
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title={title} layout="sheet">
          {gone.some((mark) => mark.format !== "audio") && (
            <p className="text-ink-muted text-sm">{t("noEbook")}</p>
          )}
          {gone.some((mark) => mark.format === "audio") && (
            <p className="text-ink-muted text-sm">{t("noAudiobook")}</p>
          )}
          <MarkList
            marks={marks}
            pageCount={book.pageCount}
            onJump={jumpTo}
            onEdit={setNoted}
            onColour={(mark) => void actions.edit(mark)}
            onShare={(mark, shared) => void actions.share(mark, shared)}
            onRemove={actions.remove}
          />
        </DialogContent>
      </Dialog>
      <NoteDialog
        mark={noted}
        onClose={() => setNoted(null)}
        onSave={(mark) => void actions.edit(mark)}
      />
    </section>
  );
}
