import { useTranslation } from "react-i18next";
import { useFormat } from "../../lib/format";

/** Authors and series in one line, as far as they are known. */
export function useBookLine() {
  const { t } = useTranslation("imports");
  const format = useFormat();
  return ({
    authors,
    series,
  }: {
    authors: string[];
    series: { name: string; position: number | null } | null;
  }) =>
    [
      authors.length > 0 ? format.list(authors) : null,
      series
        ? series.position === null
          ? series.name
          : t("series", {
              name: series.name,
              position: format.number(series.position),
            })
        : null,
    ]
      .filter((text) => text !== null)
      .join(" · ");
}
