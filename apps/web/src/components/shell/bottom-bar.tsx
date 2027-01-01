import { Link } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { ActivityPill } from "../../features/activity/activity-pill";
import { useFind } from "../../features/find/use-find";
import { Button } from "../ui/button";
import { Thumb } from "../ui/segmented";
import { usePlaces } from "./nav";
import { NeedsBadge } from "./needs-badge";

/** The menu below `md`, a card that floats at the bottom of the window. */
export function BottomBar() {
  const { t } = useTranslation(["common", "find"]);
  const find = useFind();
  const places = usePlaces();
  const last = useRef<HTMLElement>(null);
  return (
    <nav
      aria-label={t("nav.main")}
      className="flex shrink-0 flex-col gap-1 rounded-[28px] bg-surface/94 p-1.5 shadow-float backdrop-blur-[18px] backdrop-saturate-[1.6] md:hidden forced-colors:border"
    >
      <ActivityPill variant="bar" />
      <div className="flex gap-1">
        <ul className="relative isolate flex min-w-0 flex-1 gap-0.5">
          {places.map(
            ({ key, to, icon: Icon, text, isCurrent, needs, linkProps }) => (
              <li key={key} className="flex-1">
                <Link
                  to={to}
                  {...linkProps}
                  // Four words in a row: they grow with the text only as far as
                  // the window's width lets them.
                  className="relative flex h-[52px] flex-col items-center justify-center gap-[3px] rounded-[22px] font-[580] text-[clamp(12px,0.75rem,max(12px,3.4vw))] text-ink-muted leading-[1.08] no-underline transition-colors hover:text-ink data-[status=active]:text-accent"
                >
                  {isCurrent && (
                    <Thumb
                      last={last}
                      className="bg-accent-tint shadow-none forced-colors:border-3 forced-colors:border-[Highlight]"
                    />
                  )}
                  <Icon aria-hidden size={22} strokeWidth={1.75} />
                  {text}
                  {needs > 0 && (
                    <NeedsBadge
                      count={needs}
                      className="absolute top-0.5 left-1/2 ml-1.5 h-[18px] min-w-[18px] text-xs"
                    />
                  )}
                </Link>
              </li>
            ),
          )}
        </ul>
        <Button
          size="big"
          data-find
          aria-label={t("find:title")}
          onClick={() => find.open()}
          className="w-[52px] shrink-0 px-0 forced-colors:border"
        >
          <Plus aria-hidden size={24} strokeWidth={2} />
        </Button>
      </div>
    </nav>
  );
}
