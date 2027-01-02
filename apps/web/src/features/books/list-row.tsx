import { MoreHorizontal } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { useTranslation } from "react-i18next";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import { HeldRow } from "../../components/ui/held-row";
import type { HeldKey } from "../../lib/held";
import { FormatIcon } from "./format-icon";

const row =
  "flex flex-wrap items-center gap-x-3.5 gap-y-2.5 border-border border-t py-3 pr-2 pl-3.5 first:border-t-0 md:pr-3 md:pl-4";

/**
 * One row of "Copies and files": its format, what it is, its status, the one
 * button for it and the "…" with the rest.
 */
export function ListRow({
  held,
  format,
  name,
  title,
  badge,
  action,
  reason,
  menu,
  menuRef,
  menuLabel,
  onMenuClosed,
  menuDisabled,
  children,
}: {
  /** What its removal is held as, and says while it can be undone. */
  held?: { key: HeldKey; label: string };
  format: "print" | "ebook" | "audiobook";
  name: string;
  /** What stands in place of the name. */
  title?: ReactNode;
  badge?: ReactNode;
  action?: ReactNode;
  /** Why the button failed, in a line of its own so that nothing else moves. */
  reason?: ReactNode;
  /** The items of the "…" menu. */
  menu?: ReactNode;
  /** The "…" itself, for what has to give focus back to it. */
  menuRef?: Ref<HTMLButtonElement>;
  /** Names the "…", where "More for" and the row's name are not enough. */
  menuLabel?: string;
  onMenuClosed?: (event: Event) => void;
  /** While what the menu holds is still on its way. */
  menuDisabled?: boolean;
  /** The lines under the name. */
  children: ReactNode;
}) {
  const { t } = useTranslation("books");
  const content = (
    <>
      <FormatIcon
        format={format}
        size={22}
        strokeWidth={1.75}
        className="text-ink-muted"
      />
      <div className="flex min-w-0 flex-[1_1_130px] flex-col gap-0.5">
        <span className="font-semibold text-[15px] leading-5 md:text-sm">
          {title ?? name}
        </span>
        {children}
      </div>
      {badge}
      <div className="ml-auto flex items-center gap-1">
        {action}
        {menu && (
          <DropdownMenu>
            <DropdownMenuTrigger
              ref={menuRef}
              aria-label={menuLabel ?? t("contents.more", { name })}
              disabled={menuDisabled}
              className="disabled:pointer-events-none disabled:opacity-60 flex size-11 cursor-pointer items-center justify-center rounded-lg text-ink-muted hover:bg-raised hover:text-ink md:size-9"
            >
              <MoreHorizontal aria-hidden size={18} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" onCloseAutoFocus={onMenuClosed}>
              {menu}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <div className="basis-full text-right empty:hidden">{reason}</div>
    </>
  );
  if (!held) return <li className={row}>{content}</li>;
  return (
    <HeldRow held={held.key} label={held.label} className={row}>
      {content}
    </HeldRow>
  );
}

export const rowDetail = "text-[13px] text-ink-muted leading-[18px]";

export const dangerItem = "text-danger data-[highlighted]:text-danger";
