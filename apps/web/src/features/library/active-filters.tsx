import { X } from "lucide-react";
import { type RefObject, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Pill } from "../../components/ui/pill";
import { cn } from "../../lib/cn";
import type { Filter } from "./library-filters";
import type { LibrarySearch } from "./search";

const notASwitch = { "aria-pressed": undefined };

/** The search and the filters that are set, each with a way to take it away. */
export function ActiveFilters({
  q,
  filters,
  onChange,
  onSearch,
  afterLast,
  className,
}: {
  q: string | undefined;
  filters: Filter[];
  onChange: (changes: Partial<LibrarySearch>) => void;
  /** Opens the field with the search in it. */
  onSearch: () => void;
  /** Takes the focus when no other chip follows the one taken away. */
  afterLast: RefObject<HTMLElement | null>;
  className?: string;
}) {
  const { t } = useTranslation(["library", "find"]);
  const list = useRef<HTMLUListElement>(null);
  const chips = [
    ...(q
      ? [{ key: "q", label: t("searched"), name: q, without: { q: undefined } }]
      : []),
    ...filters
      .filter((filter) => filter.value !== undefined)
      .map((filter) => ({
        key: filter.key,
        label: filter.label,
        // Whatever it was may be deleted by now.
        name: filter.chosen ?? filter.label,
        without: filter.write(undefined),
      })),
  ];
  if (chips.length === 0) return null;
  return (
    <ul ref={list} className={cn("flex flex-wrap gap-2", className)}>
      {chips.map((chip, index) => (
        <li key={chip.key} className="flex min-w-0 max-w-full gap-1">
          {chip.key === "q" && (
            <Pill
              pressed
              {...notASwitch}
              aria-label={t("find:changeSearch", { q: chip.name })}
              onClick={onSearch}
              className="h-(--h-usual) min-w-0"
            >
              <span className="truncate">{chip.name}</span>
            </Pill>
          )}
          <Pill
            pressed
            // It takes a filter away and is no switch.
            {...notASwitch}
            aria-label={t("clearFilter", {
              filter: chip.label,
              value: chip.name,
            })}
            data-clear
            onClick={() => {
              const next =
                list.current?.querySelectorAll<HTMLElement>("[data-clear]")[
                  index + 1
                ];
              (next ?? afterLast.current)?.focus();
              onChange(chip.without);
            }}
            className={cn("h-(--h-usual)", chip.key !== "q" && "pr-2.5")}
          >
            {chip.key !== "q" && <span className="truncate">{chip.name}</span>}
            <X aria-hidden size={15} className="shrink-0" />
          </Pill>
        </li>
      ))}
    </ul>
  );
}
