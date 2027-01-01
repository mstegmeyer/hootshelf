import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { listGenres } from "../../data/genres.ts";
import { useLocalData } from "../../use-local-data.ts";
import { PickerRow } from "../shell/picker-row.tsx";
import { usePickSheet } from "../shell/use-pick-sheet.ts";
import { useGenreName } from "./genre-name.ts";

export function GenreRow({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const { t } = useTranslation("genres");
  const genreName = useGenreName();
  const genre = useLocalData(listGenres).find((g) => g.id === value);
  const pick = usePickSheet();
  // "Edit genres" may have deleted the chosen one while the form stayed open.
  const had = useRef(false);
  useEffect(() => {
    if (had.current && !genre && value !== null) onChange(null);
    had.current = genre !== undefined;
  }, [genre, value, onChange]);

  return (
    <PickerRow
      label={t("genre")}
      value={genre ? genreName(genre) : t("none")}
      onPress={() =>
        pick({ kind: "genre", title: t("genre"), value, onPick: onChange })
      }
    />
  );
}
