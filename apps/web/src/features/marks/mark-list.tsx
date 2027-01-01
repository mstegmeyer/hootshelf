import {
  clock,
  excerpt,
  highlightColours,
  markPlace,
  pageAt,
  sortMarks,
} from "@hootshelf/core";
import { Bookmark, MoreHorizontal } from "lucide-react";
import { useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import { cn } from "../../lib/cn";
import type { Mark } from "./marks";
import { NoteField } from "./note-field";
import { Swatch } from "./tint";

type Props = {
  marks: readonly Mark[];
  /** The book's length in pages, for an EPUB's page numbers. */
  pageCount: number | null;
  /** What choosing a row does; undefined for a place that cannot be shown here. */
  onJump: (mark: Mark) => (() => void) | undefined;
  /** Saves a highlight's new colour. */
  onColour?: (mark: Mark) => void;
  onShare?: (mark: Mark, shared: boolean) => void;
  /** Opens the note in a window of its own, where none is typed on the card. */
  onEdit?: (mark: Mark) => void;
  onSaveNote?: (mark: Mark, note: string | null) => Promise<void>;
  onRemove: (mark: Mark) => void;
};

export function MarkRow({
  mark,
  pageCount,
  onJump,
  onColour,
  onShare,
  onEdit,
  onSaveNote,
  onRemove,
}: Omit<Props, "marks"> & {
  mark: Mark;
}) {
  const { t } = useTranslation(["marks", "reader"]);
  const place = markPlace(mark);
  const jump = mark.found ? onJump(mark) : undefined;
  const page =
    place?.format === "epub" &&
    pageCount !== null &&
    pageCount > 0 &&
    place.locations.totalProgression !== undefined
      ? pageAt(place.locations.totalProgression, pageCount)
      : null;
  const main =
    place?.format === "audio"
      ? // The place counts from its chapter, and all else from the book's start.
        clock(mark.time ?? place.time)
      : place?.format === "pdf"
        ? t("pageInApp", { page: place.index + 1 })
        : excerpt(place?.text.highlight ?? "") ||
          (page === null ? t("bookmarks") : t("page", { page }));
  const chapter = place && place.format !== "pdf" ? place.title : undefined;
  const { colour } = mark;
  const meta = [
    colour && t(`marks:${colour}`),
    chapter,
    mark.shared && t("marks:sharedWithHousehold"),
  ]
    .filter(Boolean)
    .join(" · ");

  const nameId = useId();
  const row = useRef<HTMLLIElement>(null);
  /** What takes the focus when this row is removed, found while it is here. */
  const successor = useRef<HTMLElement>(null);

  /** The next row, else the one before, else the list's heading. */
  const findSuccessor = () => {
    const list = row.current?.closest("[data-mark-list]");
    const rows = [...(list?.querySelectorAll("[data-mark-row]") ?? [])];
    const at = rows.indexOf(row.current as HTMLLIElement);
    const next = rows[at + 1] ?? rows[at - 1];
    return (
      next?.querySelector("button") ??
      // The heading goes with the last row.
      list?.querySelector<HTMLElement>("[data-mark-heading]") ??
      document.getElementById("main")
    );
  };

  const content = (
    <>
      {colour ? (
        <Swatch colour={colour} className="mt-0.5 self-start" />
      ) : (
        mark.format !== "audio" && (
          <Bookmark
            aria-hidden
            size={16}
            fill="currentColor"
            className="mt-0.5 shrink-0 self-start text-accent"
          />
        )
      )}
      {mark.format !== "audio" && (
        <span className="sr-only">
          {colour ? t("marks:highlight") : t("marks:bookmarks")}
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span
          id={nameId}
          className={cn(
            "line-clamp-2 text-sm",
            place?.format === "epub" && "font-serif",
          )}
        >
          {main}
        </span>
        {mark.note && !onSaveNote && (
          <span className="line-clamp-3 whitespace-pre-line font-semibold text-sm">
            {mark.note}
          </span>
        )}
        {meta && <span className="text-ink-muted text-xs">{meta}</span>}
      </span>
      {page !== null && (
        <span className="shrink-0 text-ink-muted text-xs tabular-nums">
          {page}
        </span>
      )}
    </>
  );
  const box = "flex min-h-11 min-w-0 flex-1 items-center gap-3 px-2 py-2.5";

  return (
    <li ref={row} data-mark-row>
      <div className="flex items-center gap-1">
        {jump ? (
          <button
            type="button"
            onClick={jump}
            className={`${box} cursor-pointer rounded-lg text-left hover:bg-raised`}
          >
            {content}
          </button>
        ) : (
          <div className={box}>{content}</div>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={t("reader:more")}
            aria-describedby={nameId}
            className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-ink-muted hover:bg-raised hover:text-ink touch:size-11"
          >
            <MoreHorizontal aria-hidden size={18} />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            onCloseAutoFocus={(event) => {
              if (!successor.current) return;
              event.preventDefault();
              successor.current.focus();
              successor.current = null;
            }}
          >
            {colour && (
              <>
                <DropdownMenuLabel>{t("marks:colour")}</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={colour}>
                  {highlightColours.map((choice) => (
                    <DropdownMenuRadioItem
                      key={choice}
                      value={choice}
                      onSelect={() => onColour?.({ ...mark, colour: choice })}
                    >
                      {t(`marks:${choice}`)}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
                <DropdownMenuSeparator />
              </>
            )}
            {onEdit && (
              <DropdownMenuItem onSelect={() => onEdit(mark)}>
                {mark.note ? t("editNote") : t("addNote")}
              </DropdownMenuItem>
            )}
            {colour && (
              <DropdownMenuItem onSelect={() => onShare?.(mark, !mark.shared)}>
                {mark.shared ? t("marks:stopSharing") : t("marks:share")}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem
              onSelect={() => {
                successor.current = findSuccessor();
                onRemove(mark);
              }}
            >
              {colour ? t("marks:removeHighlight") : t("marks:remove")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {onSaveNote && (
        <div className="pr-10 pl-2">
          <NoteField mark={mark} onSave={onSaveNote} about={nameId} />
        </div>
      )}
    </li>
  );
}

/** Bookmarks in book order, those of an earlier file at the end. */
export function MarkList({ marks: all, ...actions }: Props) {
  const { t } = useTranslation("marks");
  const { found, earlier } = sortMarks(all);
  const rows = (marks: Mark[]) => (
    <ul className="-mx-2 flex flex-col">
      {marks.map((mark) => (
        <MarkRow key={mark.id} {...actions} mark={mark} />
      ))}
    </ul>
  );
  return (
    <div data-mark-list className="flex flex-col gap-4">
      {found.length > 0 && rows(found)}
      {earlier.length > 0 && (
        <section className="flex flex-col gap-1">
          <h3 className="font-semibold text-sm">{t("earlier")}</h3>
          <p className="text-ink-muted text-sm">{t("earlierText")}</p>
          {rows(earlier)}
        </section>
      )}
    </div>
  );
}
