import { openAtFirst, placeRows, type TreePlace } from "@hootshelf/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { type PickItem, PickList } from "../../components/ui/pick-list";

type Extra = { id: string; label: string; count?: string };

/** The places as a tree that folds, or with a search all that were found. */
export function PlaceList({
  label,
  places,
  chosen,
  none,
  last,
  countOf,
  searchable = true,
  inline,
  onChoose,
}: {
  label: string;
  places: readonly TreePlace[];
  /** The chosen place's id; empty for `none`. */
  chosen: string;
  /** The row above the tree, whose value is empty. */
  none: Omit<Extra, "id">;
  /** A row under the tree. */
  last?: Extra;
  countOf?: (id: string) => string | undefined;
  searchable?: boolean;
  inline?: boolean;
  onChoose: (id: string) => void;
}) {
  const { t } = useTranslation("locations");
  const [search, setSearch] = useState("");
  const [toggled, setToggled] = useState<ReadonlySet<string>>();
  const open = toggled ?? openAtFirst(places, chosen);
  const searching = search.trim() !== "";
  const extra = ({ id, ...row }: Extra): PickItem => ({
    ...row,
    key: id,
    selected: id === chosen,
    choose: () => onChoose(id),
  });
  const rows = placeRows(places, open, search).map(
    ({ place, depth, folds, open: isOpen, onTheWay }): PickItem => ({
      key: place.id,
      label: place.name,
      count: countOf?.(place.id),
      depth,
      muted: onTheWay,
      selected: place.id === chosen,
      choose: () => onChoose(place.id),
      open: isOpen,
      toggle: folds
        ? () => {
            const next = new Set(open);
            if (!next.delete(place.id)) next.add(place.id);
            setToggled(next);
          }
        : undefined,
      toggleLabel: t(isOpen ? "hideInside" : "showInside", {
        name: place.name,
      }),
    }),
  );

  return (
    <PickList
      tree
      inline={inline}
      label={label}
      search={
        searchable
          ? { label: t("find"), value: search, onChange: setSearch }
          : undefined
      }
      groups={[
        {
          items: searching
            ? rows
            : [
                extra({ ...none, id: "" }),
                ...rows,
                ...(last ? [extra(last)] : []),
              ],
        },
      ]}
      empty={searching && rows.length === 0 ? t("noneFound") : undefined}
    />
  );
}
