import { useTranslation } from "react-i18next";
import { EmptyTab } from "../../../features/shell/empty-tab.tsx";

export default function ReadingTab() {
  const { t } = useTranslation();
  return <EmptyTab title={t("nav.reading")} />;
}
