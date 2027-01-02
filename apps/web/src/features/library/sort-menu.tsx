import { ArrowDownUp } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import {
  type LibraryFilters,
  type LibrarySearch,
  type LibrarySort,
  sortParam,
  sorts,
} from "./search";

export function SortMenu({
  filters,
  onChange,
}: {
  filters: LibraryFilters;
  onChange: (changes: Partial<LibrarySearch>) => void;
}) {
  const { t } = useTranslation("library");
  const offered: readonly LibrarySort[] = filters.series
    ? ["series", ...sorts]
    : sorts;
  const value = filters.sort ?? (filters.series ? "series" : "added");
  const name = `${t("sort.label")}: ${t(`sort.${value}`)}`;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          aria-label={name}
          title={name}
          className="w-(--h-usual) px-0"
        >
          <ArrowDownUp aria-hidden size={18} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(next) => {
            const sort = offered.find((sort) => sort === next);
            if (sort) onChange({ sort: sortParam(sort, filters) });
          }}
        >
          {offered.map((sort) => (
            <DropdownMenuRadioItem key={sort} value={sort}>
              {t(`sort.${sort}`)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
