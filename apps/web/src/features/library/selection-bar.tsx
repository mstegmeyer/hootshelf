import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/cn";
import { usePlayer } from "../audiobooks/player";

/**
 * The bar at the bottom of the library in selection mode: the count,
 * "Select all shown" and "Cancel". It sits above the tab bar and
 * the player bar; Escape leaves selection mode as Cancel does.
 */
export function SelectionBar({
  bookIds,
  onSelectAll,
  onDone,
}: {
  /** The selected books shown. */
  bookIds: string[];
  onSelectAll: () => void;
  /** Leaves selection mode. */
  onDone: () => void;
}) {
  const { t } = useTranslation("library");
  const { playing } = usePlayer();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) onDone();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onDone]);

  return (
    <section
      aria-label={t("selection.bar")}
      className={cn(
        "fixed inset-x-0 z-30 px-3 md:left-[232px] md:px-10",
        playing
          ? "bottom-[calc(121px+max(env(safe-area-inset-bottom),8px))] md:bottom-[80px]"
          : "bottom-[calc(59px+max(env(safe-area-inset-bottom),8px))] md:bottom-6",
      )}
    >
      <div className="mx-auto flex max-w-[760px] flex-wrap items-center gap-2 rounded-2xl bg-ink p-2 pl-4 text-white shadow-lg">
        <p
          aria-live="polite"
          className="order-1 mr-auto font-semibold text-sm leading-5"
        >
          {t("selection.count", { count: bookIds.length })}
        </p>
        <div className="order-2 flex md:order-3">
          <Button
            variant="ghost"
            onClick={onSelectAll}
            className="px-3 text-white hover:bg-white/10 hover:text-white"
          >
            {t("selection.selectAll")}
          </Button>
          <Button
            variant="ghost"
            onClick={onDone}
            className="px-3 text-white hover:bg-white/10 hover:text-white"
          >
            {t("selection.cancel")}
          </Button>
        </div>
      </div>
    </section>
  );
}
