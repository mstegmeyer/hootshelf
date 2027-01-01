import { Link } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import { Search } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { fieldClass } from "../../components/ui/field";
import { cn } from "../../lib/cn";
import { settingsTabs } from "./pages";
import { findSettings, type SettingsEntry } from "./settings-search";
import { settingsEntries } from "./settings-search-entries";

/** "Find a setting": what is found opens its tab at the setting. */
export function SettingsSearchField({
  isAdmin,
  onChoose,
}: {
  isAdmin: boolean;
  onChoose: (entry: SettingsEntry) => void;
}) {
  const { t } = useTranslation([
    "settings",
    "common",
    "account",
    "audiobooks",
    "users",
    "catalogues",
  ]);
  const [q, setQ] = useState("");
  const results = useRef<HTMLDivElement>(null);
  const found = findSettings(
    settingsEntries(t as unknown as TFunction, isAdmin),
    q,
  );

  return (
    <search className="relative w-full @min-[34rem]:w-[260px]">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          results.current?.querySelector("a")?.click();
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") setQ("");
        }}
      >
        <Search
          aria-hidden
          size={18}
          className="-translate-y-1/2 pointer-events-none absolute top-1/2 left-3.5 text-ink-muted"
        />
        <input
          type="search"
          aria-label={t("search.label")}
          placeholder={t("search.label")}
          autoComplete="off"
          value={q}
          onChange={(event) => setQ(event.target.value)}
          className={cn(
            fieldClass,
            "h-[42px] w-full rounded-[21px] pr-3 pl-10",
          )}
        />
      </form>
      {q.trim() && (
        <div
          ref={results}
          className="absolute top-full right-0 z-20 mt-1.5 max-h-[60vh] w-full overflow-auto rounded-2xl border border-border bg-surface p-1.5 shadow-lg"
        >
          <p role="status" className={found.length ? "sr-only" : "px-3 py-2"}>
            {found.length
              ? t("search.found", { count: found.length })
              : t("search.none")}
          </p>
          <ul>
            {found.map((entry) => {
              const { to } =
                settingsTabs.find(({ key }) => key === entry.tab) ??
                settingsTabs[0];
              return (
                <li key={entry.anchor}>
                  <Link
                    to={to}
                    hash={entry.anchor}
                    onClick={() => {
                      setQ("");
                      onChoose(entry);
                    }}
                    className="flex min-h-11 flex-col justify-center rounded-xl px-3 py-1.5 no-underline hover:bg-raised"
                  >
                    <span className="font-semibold text-ink">
                      {entry.label}
                    </span>
                    <span className="text-ink-muted text-sm">
                      {t(`pages.${entry.tab}.title`)}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </search>
  );
}
