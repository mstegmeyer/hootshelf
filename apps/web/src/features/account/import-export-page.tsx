import { localTimeZone } from "@hootshelf/core";
import { Link } from "@tanstack/react-router";
import { Download, Upload } from "lucide-react";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../../components/shell/page-header";
import { buttonVariants } from "../../components/ui/button";
import { api } from "../../lib/api";
import { useDocumentTitle } from "../../lib/document-title";
import { Section } from "./section";

export function ImportExportPage() {
  const { t } = useTranslation(["account", "export", "settings"]);
  const title = t("settings:pages.importExport.title");
  useDocumentTitle(title);
  return (
    <>
      <PageHeader
        title={title}
        subtitle={t("settings:pages.importExport.description")}
      />
      <div className="flex max-w-2xl flex-col gap-5">
        <Section
          title={t("readingImportTitle")}
          intro={t("readingImportIntro")}
        >
          <Link
            to="/reading-import"
            className={buttonVariants({
              variant: "secondary",
              className: "self-start",
            })}
          >
            <Upload aria-hidden size={16} />
            {t("readingImportAction")}
          </Link>
        </Section>
        <Section title={t("export:title")} intro={t("export:description")}>
          <div className="flex flex-wrap gap-2">
            <a
              href={api.export["library.csv"].$path({
                query: { timeZone: localTimeZone() },
              })}
              download
              className={buttonVariants({ variant: "secondary" })}
            >
              <Download aria-hidden size={16} />
              {t("export:library.download")}
            </a>
            <a
              href={api.export["reading.csv"].$path({
                query: { timeZone: localTimeZone() },
              })}
              download
              className={buttonVariants({ variant: "secondary" })}
            >
              <Download aria-hidden size={16} />
              {t("export:reading.download")}
            </a>
          </div>
        </Section>
      </div>
    </>
  );
}
