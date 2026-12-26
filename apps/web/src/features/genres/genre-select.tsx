import { findOptions, mostUsed } from "@hootshelf/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { PickList } from "../../components/ui/pick-list";
import { PickerField } from "../../components/ui/picker";
import { useSortedGenres } from "./queries";

/** Picks a genre, or with the empty value none. */
export function GenreSelect({
  value,
  onChange,
  autoFocus,
}: {
  value: string;
  onChange: (genreId: string) => void;
  autoFocus?: boolean;
}) {
  const { t } = useTranslation("genres");
  const genres = useSortedGenres();
  const chosen = genres.find((genre) => genre.id === value);
  return (
    <PickerField
      label={t("genre")}
      autoFocus={autoFocus}
      value={chosen?.label ?? (value ? null : t("none"))}
    >
      {(close) => (
        <GenreList
          value={value}
          onChoose={(genreId) => {
            onChange(genreId);
            close();
          }}
        />
      )}
    </PickerField>
  );
}

function GenreList({
  value,
  onChoose,
}: {
  value: string;
  onChoose: (genreId: string) => void;
}) {
  const { t } = useTranslation(["genres", "common"]);
  const genres = useSortedGenres();
  const [search, setSearch] = useState("");
  const searching = search.trim() !== "";
  const item = (id: string, label: string, group = "all") => ({
    key: `${group}-${id}`,
    label,
    selected: id === value && group === "all",
    choose: () => onChoose(id),
  });
  const used = mostUsed(
    genres.map((genre) => ({ ...genre, count: genre.bookCount })),
  );
  const found = findOptions(genres, search);

  return (
    <PickList
      label={t("genre")}
      search={{ label: t("find"), value: search, onChange: setSearch }}
      groups={
        searching
          ? [{ items: found.map((g) => item(g.id, g.label)) }]
          : [
              ...(used.length > 0
                ? [
                    {
                      heading: t("common:mostUsed"),
                      items: used.map((g) => item(g.id, g.label, "used")),
                    },
                  ]
                : []),
              {
                heading: t("all"),
                items: [
                  item("", t("none")),
                  ...genres.map((g) => item(g.id, g.label)),
                ],
              },
            ]
      }
      empty={searching && found.length === 0 ? t("noneFound") : undefined}
    />
  );
}
