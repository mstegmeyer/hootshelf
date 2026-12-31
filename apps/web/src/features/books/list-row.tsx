import { MoreHorizontal } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { useTranslation } from "react-i18next";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import { FormatIcon } from "./format-icon";

/**
 * One row of "Copies and files": its format, what it is, its status, the one
 * button for it and the "…" with the rest.
 */
export function ListRow({
  format,
  name,
  badge,
  action,
  reason,
  menu,
  menuRef,
  children,
}: {
  format: "print" | "ebook" | "audiobook";
  name: string;
  badge?: ReactNode;
  action?: ReactNode;
  /** Why the button failed, in a line of its own so that nothing else moves. */
  reason?: ReactNode;
  /** The items of the "…" menu. */
  menu?: ReactNode;
  /** The "…" itself, for what has to give focus back to it. */
  menuRef?: Ref<HTMLButtonElement>;
  /** The lines under the name. */
  children: ReactNode;
}) {
  const { t } = useTranslation("books");
  return (
    <li className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5 border-border border-t py-3 pr-2 pl-3.5 first:border-t-0 md:pr-3 md:pl-4">
      <FormatIcon
        format={format}
        size={22}
        strokeWidth={1.75}
        className="text-ink-muted"
      />
      <div className="flex min-w-0 flex-[1_1_130px] flex-col gap-0.5">
        <span className="font-semibold text-[15px] leading-5 md:text-sm">
          {name}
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
              aria-label={t("contents.more", { name })}
              className="flex size-11 cursor-pointer items-center justify-center rounded-lg text-ink-muted hover:bg-sidebar hover:text-ink md:size-9"
            >
              <MoreHorizontal aria-hidden size={18} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">{menu}</DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <div className="basis-full text-right empty:hidden">{reason}</div>
    </li>
  );
}

export const rowDetail = "text-[13px] text-ink-muted leading-[18px]";

export const dangerItem = "text-danger data-[highlighted]:text-danger";
