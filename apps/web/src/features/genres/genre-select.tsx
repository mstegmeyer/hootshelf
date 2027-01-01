import { useTranslation } from "react-i18next";
import { PickerField } from "../../components/ui/picker";
import { GenreList } from "./genre-list";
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
          mode="choose"
          value={value}
          onChoose={(genreId) => {
            onChange(genreId ?? "");
            close();
          }}
        />
      )}
    </PickerField>
  );
}
