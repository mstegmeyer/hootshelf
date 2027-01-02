import { Check, ChevronRight, Search } from "lucide-react";
import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useState,
} from "react";
import { cn } from "../../lib/cn";
import { Ring } from "./ring";

export type PickItem = {
  key: string;
  label: string;
  choose: () => void;
  selected?: boolean;
  /** Stands at the end, such as the number of books. */
  count?: string;
  icon?: ReactNode;
  /** What it does is under way. */
  busy?: boolean;
  muted?: boolean;
  /** Stands out as an action, not a value. */
  accent?: boolean;
  /** In a tree: how far inside other items it is. */
  depth?: number;
  /** In a tree: whether what is inside shows; unset where nothing can fold. */
  open?: boolean;
  toggle?: () => void;
  toggleLabel?: string;
};

export type PickGroup = { heading?: string; items: PickItem[] };

export type PickSearch = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength?: number;
};

/**
 * The rows of a picker with a search field on top. The cursor stays in the
 * field (without one, on the list) while the arrow keys move through the rows.
 */
export function PickList({
  label,
  search,
  above,
  tree = false,
  inline = false,
  groups,
  empty,
}: {
  /** What the list is of. */
  label: string;
  search?: PickSearch;
  /** Stands between the search field and the rows. */
  above?: ReactNode;
  tree?: boolean;
  /** It stands between other things, and what is around them scrolls. */
  inline?: boolean;
  groups: PickGroup[];
  /** Says that nothing was found. */
  empty?: string;
}) {
  const id = useId();
  const [activeKey, setActiveKey] = useState<string>();
  const items = groups.flatMap((group) => group.items);
  const searching = Boolean(search?.value.trim());
  const found = items.findIndex((item) => item.key === activeKey);
  const active =
    found >= 0
      ? found
      : searching
        ? // The first hit, not a place that is only on the way to it.
          items.findIndex((item) => !item.muted)
        : items.findIndex((item) => item.selected);
  const activeId = items[active] ? `${id}-${active}` : undefined;
  // Until a key or a search moves it, the chosen row's own mark is enough.
  const showActive = searching || found >= 0;

  const inSight = inline && !showActive ? undefined : activeId;

  useEffect(() => {
    if (inSight) {
      document.getElementById(inSight)?.scrollIntoView({ block: "nearest" });
    }
  }, [inSight]);

  const onKeyDown = (event: KeyboardEvent) => {
    const item = items[active];
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      const from = active < 0 && step < 0 ? 0 : active;
      setActiveKey(items[(from + step + items.length) % items.length]?.key);
    } else if (event.key === "Enter") {
      event.preventDefault();
      item?.choose();
    } else if (
      !searching &&
      item?.toggle &&
      ((event.key === "ArrowRight" && !item.open) ||
        (event.key === "ArrowLeft" && item.open))
    ) {
      event.preventDefault();
      setActiveKey(item.key);
      item.toggle();
    }
  };

  const row = (item: PickItem) => {
    const index = items.indexOf(item);
    const rowId = `${id}-${index}`;
    return (
      <div
        key={item.key}
        role="presentation"
        className={cn(
          "flex min-h-10 items-stretch rounded-control touch:min-h-11",
          tree && !item.depth && "border-border border-t first:border-t-0",
          item.selected ? "bg-accent-tint" : "hover:bg-raised",
          showActive &&
            index === active &&
            (item.selected ? "ring-2 ring-accent ring-inset" : "bg-raised"),
        )}
      >
        <button
          type="button"
          tabIndex={-1}
          id={rowId}
          {...(tree
            ? {
                role: "treeitem",
                "aria-level": (item.depth ?? 0) + 1,
                "aria-expanded": item.toggle ? item.open : undefined,
                "aria-selected": item.selected ?? false,
              }
            : { role: "option", "aria-selected": item.selected ?? false })}
          aria-labelledby={`${rowId}-label`}
          aria-describedby={item.count ? `${rowId}-count` : undefined}
          aria-busy={item.busy || undefined}
          // Keeps the cursor where the keys are heard.
          onMouseDown={(event) => event.preventDefault()}
          onClick={item.choose}
          className={cn(
            "flex min-w-0 flex-1 cursor-pointer items-stretch px-2.5 text-left text-base md:text-sm",
            item.muted && "text-ink-muted",
            item.accent && "font-medium text-accent",
            item.selected && "font-semibold text-accent",
          )}
        >
          {Array.from({ length: item.depth ?? 0 }, (_, level) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: the lines are all alike
              key={level}
              aria-hidden
              className="ml-1.5 w-[17px] shrink-0 border-control/50 border-l"
            />
          ))}
          <span className="flex min-w-0 flex-1 items-center gap-2 py-1.5">
            {item.busy ? <Ring phase="working" /> : item.icon}
            <span
              id={`${rowId}-label`}
              className={cn(
                "min-w-0 flex-1 break-words",
                tree && !item.depth && "font-semibold",
              )}
            >
              {item.label}
            </span>
            {item.selected && (
              <Check aria-hidden size={16} className="shrink-0" />
            )}
            {item.count && (
              <span id={`${rowId}-count`} className="text-ink-muted">
                {item.count}
              </span>
            )}
          </span>
        </button>
        {item.toggle ? (
          <button
            type="button"
            tabIndex={-1}
            aria-label={item.toggleLabel}
            onMouseDown={(event) => event.preventDefault()}
            onClick={item.toggle}
            className="flex w-11 shrink-0 cursor-pointer items-center justify-center rounded-md text-ink-muted hover:text-ink md:w-9"
          >
            <ChevronRight
              aria-hidden
              size={16}
              className={cn(item.open && "rotate-90")}
            />
          </button>
        ) : (
          tree && !searching && <span className="w-11 shrink-0 md:w-9" />
        )}
      </div>
    );
  };

  const list = {
    id,
    role: tree ? "tree" : "listbox",
    "aria-label": label,
    "aria-activedescendant": search ? undefined : activeId,
    tabIndex: search ? -1 : 0,
    onKeyDown: search ? undefined : onKeyDown,
    className: "flex flex-col",
  };

  return (
    <>
      {search && (
        <div className="relative shrink-0">
          <Search
            aria-hidden
            size={16}
            className="-translate-y-1/2 absolute top-1/2 left-3 text-ink-muted"
          />
          <input
            type="text"
            role="combobox"
            aria-label={search.label}
            aria-expanded
            aria-controls={id}
            aria-activedescendant={activeId}
            aria-autocomplete="list"
            autoComplete="off"
            // Escape closes the popup, unlike a list under a field.
            data-closes-dialog
            placeholder={search.label}
            maxLength={search.maxLength}
            value={search.value}
            onChange={(event) => {
              setActiveKey(undefined);
              search.onChange(event.target.value);
            }}
            // Searching is not entering something into the form around it.
            onInput={(event) => event.stopPropagation()}
            onKeyDown={onKeyDown}
            className="h-11 w-full rounded-control bg-segment pr-3 pl-9 text-base text-ink md:h-[42px] md:text-sm"
          />
        </div>
      )}
      {above}
      <div className={cn(!inline && "min-h-0 flex-1 overflow-y-auto")}>
        <div {...list}>
          {groups.map((group) =>
            group.heading ? (
              // biome-ignore lint/a11y/useSemanticElements: a group of options, not of form fields
              <div
                key={group.heading}
                role="group"
                aria-label={group.heading}
                className="flex flex-col"
              >
                <span
                  aria-hidden
                  className="px-2.5 pt-2 pb-1 font-semibold text-[13px] text-ink-muted md:text-xs"
                >
                  {group.heading}
                </span>
                {group.items.map(row)}
              </div>
            ) : (
              group.items.map(row)
            ),
          )}
        </div>
        {empty && <p className="px-2.5 py-3 text-ink-muted text-sm">{empty}</p>}
      </div>
    </>
  );
}
