import { todayIso } from "@hootshelf/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useFormat } from "../../lib/format";
import { BooksDialog } from "../statistics/books-dialog";
import type { Bar } from "../statistics/queries";
import { Goals } from "./goals";
import { ReadingFigures } from "./journal-charts";
import { ListenedSection } from "./listened";
import type { Journal } from "./queries";
import { Genres, YearByYear } from "./year-bars";

/** All that stands below the year's shelf. */
export function YearSections({
  journal,
  thisMonth,
  isSelf,
  name,
}: {
  journal: Journal;
  /** 1 to 12 in the running year. */
  thisMonth: number | undefined;
  isSelf: boolean;
  /** Of the member whose year it is; missing for the household. */
  name: string | undefined;
}) {
  const [bar, onShow] = useState<Bar | null>(null);
  const { t } = useTranslation("journal");
  const format = useFormat();
  const { userId, year, statistics } = journal;
  const { averageRating, notInLibrary } = statistics;
  const notes = [
    ...(averageRating !== null
      ? [
          t("shelf.stars", {
            count: averageRating,
            value: format.number(averageRating),
          }),
        ]
      : []),
    ...(notInLibrary > 0 ? [t("shelf.outside", { count: notInLibrary })] : []),
  ];
  const whose = `${userId} ${year}`;

  return (
    <div className="mt-6 flex flex-col gap-8">
      {notes.length > 0 && (
        <p className="text-ink-muted text-sm leading-5">{notes.join(" ")}</p>
      )}
      <ReadingFigures
        statistics={statistics}
        year={year}
        thisMonth={thisMonth}
        onShow={onShow}
      />
      <ListenedSection
        key={`listened ${whose}`}
        listened={statistics.listened}
        year={year}
        isSelf={isSelf}
        namesListener={userId === undefined}
        title={
          isSelf
            ? t("listened.title")
            : name
              ? t("listened.titleOf", { name })
              : t("listened.titleHousehold")
        }
      />
      <YearByYear statistics={statistics} onShow={onShow} />
      <Goals
        key={`goals ${whose}`}
        journal={journal}
        today={todayIso()}
        isSelf={isSelf}
      />
      <Genres
        key={`genres ${whose}`}
        statistics={statistics}
        year={year}
        onShow={onShow}
      />
      {bar && (
        <BooksDialog userId={userId} bar={bar} onClose={() => onShow(null)} />
      )}
    </div>
  );
}
