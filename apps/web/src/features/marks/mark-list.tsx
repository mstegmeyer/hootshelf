import { clock, excerpt, markPlace, pageAt, sortMarks } from "@hootshelf/core";
import { MoreHorizontal } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import type { Mark } from "./marks";

type Props = {
  marks: readonly Mark[];
  /** The book's length in pages, for an EPUB's page numbers. */
  pageCount: number | null;
  /** What choosing a row does; undefined for a place that cannot be shown here. */
  onJump: (mark: Mark) => (() => void) | undefined;
  onEdit: (mark: Mark) => void;
  onRemove: (mark: Mark) => void;
};

function Row({
  mark,
  pageCount,
  onJump,
  onEdit,
  onRemove,
}: Props & {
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
      ? clock(place.time)
      : place?.format === "pdf"
        ? t("pageInApp", { page: place.index + 1 })
        : excerpt(place?.text.highlight ?? "") ||
          (page === null ? t("bookmarks") : t("page", { page }));
  const chapter = place && place.format !== "pdf" ? place.title : undefined;

  const content = (
    <>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="line-clamp-2 text-sm">{main}</span>
        {mark.note && (
          <span className="line-clamp-3 whitespace-pre-line font-semibold text-sm">
            {mark.note}
          </span>
        )}
        {chapter && (
          <span className="truncate text-ink-muted text-xs">{chapter}</span>
        )}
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
    <li className="flex items-center gap-1">
      {jump ? (
        <button
          type="button"
          onClick={jump}
          className={`${box} cursor-pointer rounded-lg text-left hover:bg-sidebar`}
        >
          {content}
        </button>
      ) : (
        <div className={box}>{content}</div>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={t("reader:more")}
          className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-ink-muted hover:bg-sidebar hover:text-ink"
        >
          <MoreHorizontal aria-hidden size={18} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => onEdit(mark)}>
            {mark.note ? t("editNote") : t("addNote")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onRemove(mark)}>
            {t("remove")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

/** Bookmarks in book order, those of an earlier file at the end. */
export function MarkList(props: Props) {
  const { t } = useTranslation("marks");
  const { found, earlier } = sortMarks(props.marks);
  const rows = (marks: Mark[]) => (
    <ul className="-mx-2 flex flex-col">
      {marks.map((mark) => (
        <Row key={mark.id} {...props} mark={mark} />
      ))}
    </ul>
  );
  return (
    <div className="flex flex-col gap-4">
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
