import { useTranslation } from "react-i18next";
import { useSettingsTitle } from "../settings/settings-title";
import { Connect } from "./connect";

export function AppsPage() {
  const { t } = useTranslation("settings");
  useSettingsTitle(t("pages.devices.title"));
  return <Connect />;
}
