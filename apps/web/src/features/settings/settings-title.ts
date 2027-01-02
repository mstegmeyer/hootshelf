import { useTranslation } from "react-i18next";
import { useDocumentTitle } from "../../lib/document-title";

/** Titles the window as "<page> · Settings · Hootshelf". */
export function useSettingsTitle(page: string) {
  const { t } = useTranslation(["common", "settings"]);
  useDocumentTitle(t("documentTitle", { page, appName: t("settings:title") }));
}
