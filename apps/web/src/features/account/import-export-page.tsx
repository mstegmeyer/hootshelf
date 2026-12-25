import { localTimeZone } from "@hootshelf/core";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Download, FolderInput, Upload } from "lucide-react";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../../components/shell/page-header";
import { buttonVariants } from "../../components/ui/button";
import { api } from "../../lib/api";
import { useDocumentTitle } from "../../lib/document-title";
import { sessionQuery } from "../../lib/session";
import { Section } from "./section";

export function ImportExportPage() {
  const { t } = useTranslation(["account", "export", "imports", "settings"]);
  const { data: session } = useSuspenseQuery(sessionQuery);
  const title = t("settings:pages.importExport.title");
  useDocumentTitle(title);
  return (
    <>
      <PageHeader title={title} />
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
        {session?.user.role === "admin" && (
          <>
            <Section title={t("imports:title")} intro={t("imports:subtitle")}>
              <Link
                to="/settings/import-ebooks"
                className={buttonVariants({
                  variant: "secondary",
                  className: "self-start",
                })}
              >
                <FolderInput aria-hidden size={16} />
                {t("imports:title")}
              </Link>
            </Section>
            <Section
              title={t("imports:audiobooks.title")}
              intro={t("imports:audiobooks.subtitle")}
            >
              <Link
                to="/settings/import-audiobooks"
                className={buttonVariants({
                  variant: "secondary",
                  className: "self-start",
                })}
              >
                <FolderInput aria-hidden size={16} />
                {t("imports:audiobooks.title")}
              </Link>
            </Section>
          </>
        )}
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
