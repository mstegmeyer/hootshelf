import { Navigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../../components/shell/page-header";
import { useDocumentTitle } from "../../lib/document-title";
import { useWide } from "../../lib/use-desktop";
import { SettingsNav } from "./settings-nav";

export function SettingsPage() {
  const { t } = useTranslation("settings");
  useDocumentTitle(t("title"));
  if (useWide()) return <Navigate to="/settings/account" replace />;

  return (
    <>
      <PageHeader title={t("title")} />
      <SettingsNav variant="list" />
    </>
  );
}
