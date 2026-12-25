import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, useMatch } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { sessionQuery } from "../../lib/session";
import { settingsGroups } from "./pages";

/** Whether an import from the server's folder is open, a part of "Import & export". */
export function useIsFolderImport() {
  const ebooks = useMatch({
    from: "/_app/settings/import-ebooks",
    shouldThrow: false,
  });
  const audiobooks = useMatch({
    from: "/_app/settings/import-audiobooks",
    shouldThrow: false,
  });
  return Boolean(ebooks ?? audiobooks);
}

/** The settings pages: beside the chosen one, or as a page of their own. */
export function SettingsNav({ variant }: { variant: "sidebar" | "list" }) {
  const { t } = useTranslation("settings");
  const { data: session } = useSuspenseQuery(sessionQuery);
  const isAdmin = session?.user.role === "admin";
  const id = useId();
  const isList = variant === "list";
  const isFolderImport = useIsFolderImport();

  return (
    <nav aria-label={t("title")} className="flex flex-col gap-5">
      {settingsGroups.map(({ key: group, pages }) => (
        <div key={group}>
          <p
            id={`${id}-${group}`}
            className="px-3 pb-1.5 font-semibold text-ink-muted text-xs uppercase tracking-wider"
          >
            {t(`groups.${group}`)}
          </p>
          <ul
            aria-labelledby={`${id}-${group}`}
            className={
              isList
                ? "overflow-hidden rounded-xl border border-border bg-surface"
                : "flex flex-col gap-0.5"
            }
          >
            {pages
              .filter((page) => isAdmin || !("adminOnly" in page))
              .map(({ key, to, icon: Icon }) =>
                isList ? (
                  <li
                    key={key}
                    className="border-border border-t first:border-t-0"
                  >
                    <Link
                      to={to}
                      className="flex items-center gap-3 px-4 py-3 text-ink no-underline hover:bg-ground hover:text-ink"
                    >
                      <Icon
                        aria-hidden
                        size={18}
                        strokeWidth={1.75}
                        className="shrink-0 text-ink-muted"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold text-sm">
                          {t(`pages.${key}.title`)}
                        </span>{" "}
                        <span className="block text-[13px] text-ink-muted leading-[18px]">
                          {t(`pages.${key}.description`)}
                        </span>
                      </span>
                      <ChevronRight
                        aria-hidden
                        size={18}
                        className="shrink-0 text-ink-muted"
                      />
                    </Link>
                  </li>
                ) : (
                  <li key={key}>
                    <Link
                      to={to}
                      {...(isFolderImport &&
                        key === "importExport" && {
                          "aria-current": "page",
                          "data-status": "active",
                        })}
                      className="flex h-10 items-center gap-3 rounded-lg px-3 font-medium text-ink-nav text-sm no-underline hover:bg-accent-tint/60 hover:text-ink-nav data-[status=active]:bg-accent-tint data-[status=active]:font-semibold data-[status=active]:text-accent-hover"
                    >
                      <Icon aria-hidden size={18} strokeWidth={1.75} />
                      {t(`pages.${key}.title`)}
                    </Link>
                  </li>
                ),
              )}
          </ul>
        </div>
      ))}
    </nav>
  );
}
