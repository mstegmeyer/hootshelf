import { clock, excerpt, markPlace, pageAt } from "@hootshelf/core";
import { useTranslation } from "react-i18next";
import type { Mark } from "../../data/marks.ts";
import { useFormat } from "../../format.ts";

/** What a list says of one's own mark. */
export function useMarkText(mark: Mark, pageCount: number | null) {
  const { t } = useTranslation("marks");
  const { number } = useFormat();
  const place = markPlace(mark);
  const at = place?.format === "epub" && place.locations.totalProgression;
  const page =
    typeof at === "number" && pageCount ? pageAt(at, pageCount) : null;
  const main =
    place?.format === "audio"
      ? // The place counts from its chapter, and all else from the book's start.
        clock(mark.time ?? place.time)
      : place?.format === "pdf"
        ? t("page", { page: number(place.index + 1) })
        : excerpt(place?.text.highlight ?? "") ||
          (page === null ? t("bookmarks") : t("page", { page: number(page) }));
  return {
    main,
    page,
    /** Whether `main` quotes the book. */
    quotes: place?.format === "epub",
    chapter: place && place.format !== "pdf" ? place.title : undefined,
    colour: mark.kind === "highlight" ? mark.colour : null,
  };
}
