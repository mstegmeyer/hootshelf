import { Link } from "@tanstack/react-router";
import { type RefObject, useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Thumb } from "../../components/ui/segmented";
import { cn } from "../../lib/cn";
import { type SettingsTab, settingsTabs } from "./pages";

/** What is jumped to, or reached with the Tab key, keeps clear of the tabs. */
function useRoomAbove(nav: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const { style } = document.documentElement;
    const observer = new ResizeObserver(([entry]) =>
      style.setProperty("--tabs", `${entry?.borderBoxSize[0]?.blockSize}px`),
    );
    if (nav.current) observer.observe(nav.current);
    return () => {
      observer.disconnect();
      style.removeProperty("--tabs");
    };
  }, [nav]);
}

/**
 * All tabs at once: in one row, or in two where the page is narrow. They stay
 * at the top while the page scrolls below them.
 */
export function SettingsTabs({
  ref,
  isAdmin,
  current,
  onPress,
}: {
  ref: RefObject<HTMLElement | null>;
  isAdmin: boolean;
  current: SettingsTab | undefined;
  onPress: () => void;
}) {
  const { t } = useTranslation("settings");
  const last = useRef<HTMLElement>(null);
  useRoomAbove(ref);

  return (
    <nav
      ref={ref}
      aria-label={t("title")}
      className={cn(
        "isolate z-5 mb-2 grid gap-0.5 rounded-[20px] bg-raised p-1.5 shadow-[0_0_0_8px_var(--color-surface)] tall:sticky tall:top-[calc(var(--sheet-top)+8px)] forced-colors:border",
        isAdmin
          ? "grid-cols-4 @min-[42rem]:grid-cols-8"
          : "grid-cols-3 @min-[42rem]:grid-cols-6",
      )}
    >
      {settingsTabs
        .filter((tab) => isAdmin || !("adminOnly" in tab))
        .map(({ key, to, icon: Icon }) => {
          const isCurrent = key === current;
          return (
            <Link
              key={key}
              to={to}
              resetScroll={false}
              aria-current={isCurrent ? "page" : undefined}
              onClick={onPress}
              className={cn(
                // The words grow with the text only as far as the row lets them.
                "relative flex h-[58px] min-w-0 flex-col items-center justify-center gap-1.5 whitespace-nowrap rounded-[15px] font-semibold text-[min(0.8125rem,3.6cqi)] leading-[1.1] no-underline transition-colors @min-[42rem]:h-[66px] @min-[42rem]:text-[min(0.875rem,1.9cqi)]",
                isCurrent
                  ? "text-accent hover:text-accent"
                  : "text-ink-muted hover:text-ink",
              )}
            >
              {isCurrent && <Thumb last={last} className="rounded-[15px]" />}
              <Icon aria-hidden size={21} strokeWidth={1.75} />
              {t(`pages.${key}.title`)}
            </Link>
          );
        })}
    </nav>
  );
}
