import { useTranslation } from "react-i18next";
import { PartHeader } from "../settings/part-header";
import { useSettingsTitle } from "../settings/settings-title";
import { GenreList } from "./genre-list";

export function GenresPage() {
  const { t } = useTranslation(["genres", "settings"]);
  useSettingsTitle(t("settings:pages.genres.title"));

  return (
    <>
      <PartHeader anchor="genres" title={t("title")} />
      <GenreList mode="edit" />
    </>
  );
}
