import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../../components/shell/page-header";
import { sessionQuery } from "../../lib/session";
import { lightUp } from "./light-up";
import { tabOf } from "./pages";
import { SettingsSearchField } from "./settings-search-field";
import { SettingsTabs } from "./settings-tabs";

/** The settings: all tabs at the top, and below them the page of the chosen one. */
export function SettingsLayout() {
  const { t } = useTranslation("settings");
  const { data: session } = useSuspenseQuery(sessionQuery);
  const isAdmin = session?.user.role === "admin";
  // The address changes at the press, the page once it is there. An address
  // outside is one the settings are being left for.
  const pathname = useRouterState({
    select: ({ location, resolvedLocation }) =>
      tabOf(location.pathname).tab || !resolvedLocation
        ? location.pathname
        : resolvedLocation.pathname,
  });
  const shown = useRouterState({ select: (s) => s.matches.at(-1)?.fullPath });
  const { tab, isSubPage } = tabOf(pathname);

  const tabs = useRef<HTMLElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const wasPressed = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once the new page is there
  useLayoutEffect(() => {
    if (!wasPressed.current) return;
    wasPressed.current = false;
    // The tabs stay under the finger, and the page starts below them.
    const end = tabs.current?.getBoundingClientRect().bottom ?? 0;
    const start = content.current?.getBoundingClientRect().top ?? 0;
    if (start < end) scrollBy({ top: start - end, behavior: "instant" });
  }, [shown]);

  return (
    <div className="@container">
      <PageHeader
        title={t("title")}
        actions={
          <SettingsSearchField
            isAdmin={isAdmin}
            onChoose={({ anchor }) => {
              if (content.current) lightUp(content.current, anchor);
            }}
          />
        }
      />
      <SettingsTabs
        ref={tabs}
        isAdmin={isAdmin}
        current={tab?.key}
        onPress={() => {
          wasPressed.current = true;
        }}
      />
      <div
        ref={content}
        className="**:[[id]]:scroll-mt-[calc(var(--tabs,0px)+16px)]"
      >
        {isSubPage && tab && (
          <Link
            to={tab.to}
            className="-mb-3 -ml-2 mt-3 inline-flex min-h-11 items-center gap-0.5 pr-3 font-medium text-base no-underline"
          >
            <ChevronLeft aria-hidden size={24} />
            {t(`pages.${tab.key}.title`)}
          </Link>
        )}
        <Outlet />
      </div>
    </div>
  );
}
