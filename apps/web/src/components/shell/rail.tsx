import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { ActivityPill } from "../../features/activity/activity-pill";
import { useFind } from "../../features/find/use-find";
import { membersQuery } from "../../features/statistics/queries";
import { Button } from "../ui/button";
import { Thumb } from "../ui/segmented";
import { AccountMenu } from "./account-menu";
import { Logo } from "./logo";
import { navItems } from "./nav";
import { isMac } from "./shortcuts";

/** The menu beside the page, from `md` on. */
export function Rail() {
  const { t } = useTranslation(["common", "find"]);
  const find = useFind();
  const { data: members } = useQuery(membersQuery);
  const hasHousehold = (members?.length ?? 0) > 1;
  const visibleItems = navItems.filter(
    ({ key }) => key !== "household" || hasHousehold,
  );
  const last = useRef<HTMLElement>(null);
  return (
    <nav
      aria-label={t("nav.main")}
      className="fixed inset-y-0 left-0 z-20 hidden w-(--sheet-left) flex-col gap-[18px] overflow-y-auto bg-[color-mix(in_srgb,var(--color-room),#000_16%)] scroll-pb-44 pt-[18px] pr-3.5 pl-[calc(env(safe-area-inset-left)+14px)] text-white md:flex forced-colors:border-r print:hidden [--focus:var(--color-white)]"
    >
      <Link
        to="/library"
        className="px-1.5 py-0.5 text-white no-underline hover:text-white"
      >
        <Logo large />
      </Link>
      <Button
        variant="glass"
        data-find
        onClick={() => find.open()}
        className="h-[46px] shrink-0 justify-start gap-2.5 rounded-[14px] px-3.5 font-[580] text-[0.9375rem] forced-colors:border"
      >
        <Search aria-hidden size={20} strokeWidth={2} />
        <span className="min-w-0 flex-1 text-left">{t("find:title")}</span>
        <kbd aria-hidden className="font-sans text-white/75 text-xs">
          {isMac() ? "⌘K" : "Ctrl K"}
        </kbd>
      </Button>
      <ul className="relative isolate flex flex-col gap-0.5">
        {visibleItems.map(({ key, to, icon: Icon }) => (
          <li key={key}>
            <Link
              to={to}
              className="relative flex h-11 items-center gap-3 rounded-[13px] px-3 font-[580] text-[0.9375rem] text-white/86 no-underline transition-colors hover:text-white not-data-[status=active]:hover:bg-white/7 data-[status=active]:text-pine"
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <Thumb
                      last={last}
                      className="rounded-[13px] bg-white shadow-none forced-colors:border-3 forced-colors:border-[Highlight]"
                    />
                  )}
                  <Icon aria-hidden size={20} strokeWidth={1.75} />
                  {t(`nav.${key}`)}
                </>
              )}
            </Link>
          </li>
        ))}
      </ul>
      {/* In a low window the entries scroll away under it. */}
      <div className="sticky bottom-0 z-10 -mx-1 mt-auto flex flex-col gap-2 bg-inherit px-1 pt-2 pb-3.5">
        <ActivityPill variant="rail" />
        <AccountMenu variant="rail" />
      </div>
    </nav>
  );
}
