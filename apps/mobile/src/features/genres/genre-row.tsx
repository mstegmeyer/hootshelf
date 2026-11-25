import { useTranslation } from "react-i18next";
import { listGenres } from "../../data/genres.ts";
import { useLocalData } from "../../use-local-data.ts";
import { ChoiceRow } from "../shell/choice-row.tsx";
import { useGenreName } from "./genre-name.ts";

/** "No genre" first, then the genres alphabetically, as the web's genre select. */
export function GenreRow({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const { t, i18n } = useTranslation("genres");
  const genreName = useGenreName();
  const collator = new Intl.Collator(i18n.resolvedLanguage);
  const genres = useLocalData(listGenres)
    .map((genre) => ({ value: genre.id, label: genreName(genre) }))
    .sort((a, b) => collator.compare(a.label, b.label));

  return (
    <ChoiceRow
      label={t("genre")}
      value={value}
      choices={[{ value: null, label: t("none") }, ...genres]}
      onChange={onChange}
    />
  );
}
