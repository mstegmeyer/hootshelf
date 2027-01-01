import { fold } from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { EditInPlace } from "../../components/ui/edit-in-place";
import { ApiError } from "../../lib/api";
import { useErrorMessage } from "../../lib/use-error-message";
import { useHeldBooks } from "../books/use-held-books";
import { seriesTally } from "../library/series-gaps";
import {
  type Series,
  seriesBooksQuery,
  useRenameSeries,
  useSeries,
} from "./queries";

/**
 * The name of the series the library is filtered by, changed where it stands,
 * and what one has of it. `withGaps` says that the list below shows its gaps.
 */
export function SeriesHeading({
  series,
  withGaps,
}: {
  series: Series;
  withGaps: boolean;
}) {
  const { t } = useTranslation("series");
  const errorMessage = useErrorMessage();
  const allSeries = useSeries();
  const rename = useRenameSeries(series.id);

  const taken = (error: unknown, name: string) => {
    if (!(error instanceof ApiError && error.code === "series_exists")) {
      return errorMessage(error as Error);
    }
    const other = allSeries.find((one) => fold(one.name) === fold(name));
    return t("exists", { name: other?.name ?? name });
  };

  return (
    <div className="mb-4 md:mb-6">
      <h2 className="font-semibold font-serif text-[22px] leading-7">
        <EditInPlace
          value={series.name}
          label={t("renameTitle", { name: series.name })}
          pressLabel={t("renamePress", { name: series.name })}
          maxLength={100}
          emptyMessage={t("nameEmpty")}
          save={rename.mutateAsync}
          reason={taken}
          className="min-h-11 md:min-h-9"
        />
      </h2>
      <Tally series={series} withGaps={withGaps} />
    </div>
  );
}

function Tally({ series, withGaps }: { series: Series; withGaps: boolean }) {
  const { t } = useTranslation("series");
  const { data } = useQuery(seriesBooksQuery(series.id));
  const going = useHeldBooks();
  if (!data) return <p className="min-h-5 text-sm" />;

  const books = data.items.filter((book) => !going.includes(book.id));
  // A series too long for one answer is only counted.
  const isWhole = !data.nextCursor;
  const { owned, of, read } = seriesTally(books, isWhole && withGaps);
  const have =
    of === undefined
      ? t("books", { count: isWhole ? owned : series.bookCount })
      : t("volumes", { owned, count: of });

  return (
    <p className="min-h-5 text-ink-muted text-sm">
      {isWhole && read > 0 ? `${have}, ${t("read", { count: read })}` : have}
    </p>
  );
}
