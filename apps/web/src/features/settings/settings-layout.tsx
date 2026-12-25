import { Link, Outlet, useMatch } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import { useTranslation } from "react-i18next";
import { SettingsNav } from "./settings-nav";

/**
 * The settings pages beside their list. Below `lg` there is no room for both:
 * `/settings` is the list, and each page has a link back to it.
 */
export function SettingsLayout() {
  const { t } = useTranslation("settings");
  const isList = Boolean(
    useMatch({ from: "/_app/settings/", shouldThrow: false }),
  );
  const isEbookImport = Boolean(
    useMatch({ from: "/_app/settings/import-ebooks", shouldThrow: false }),
  );
  const backClass =
    "-mt-2 -ml-2 inline-flex h-11 items-center gap-0.5 pr-3 font-medium text-base no-underline";

  return (
    <>
      <p className="mb-6 hidden font-semibold font-serif text-[30px] leading-9 lg:block">
        {t("title")}
      </p>
      <div className="lg:flex lg:gap-8">
        <div className="hidden w-52 shrink-0 lg:block">
          <SettingsNav variant="sidebar" />
        </div>
        <div className="min-w-0 flex-1 lg:[&_h1]:text-[26px] lg:[&_h1]:leading-8">
          {isEbookImport ? (
            // Shown at every width: the menu has no entry for this page.
            <Link to="/settings/import-export" className={backClass}>
              <ChevronLeft aria-hidden size={24} />
              {t("pages.importExport.title")}
            </Link>
          ) : (
            !isList && (
              <Link
                to="/settings"
                activeOptions={{ exact: true }}
                className={`${backClass} lg:hidden`}
              >
                <ChevronLeft aria-hidden size={24} />
                {t("title")}
              </Link>
            )
          )}
          <Outlet />
        </div>
      </div>
    </>
  );
}
