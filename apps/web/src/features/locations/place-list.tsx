import { fold, openAtFirst, placeRows, type TreePlace } from "@hootshelf/core";
import { History, Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useKept } from "../../components/ui/kept";
import { type PickItem, PickList } from "../../components/ui/pick-list";
import { Pill } from "../../components/ui/pill";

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
  latest,
  onCreate,
  onChoose,
}: {
  label: string;
  places: readonly TreePlace[];
  /** The chosen place's id; empty for `none`. */
  chosen: string;
  /** The row above the tree, whose value is empty. */
  none?: Omit<Extra, "id">;
  /** A row under the tree. */
  last?: Extra;
  countOf?: (id: string) => string | undefined;
  searchable?: boolean;
  inline?: boolean;
  /** The places chosen last, newest first: two of them are offered on top. */
  latest?: readonly string[];
  /** With it, the search field also adds a place. */
  onCreate?: (name: string, parentId: string | null) => Promise<void>;
  onChoose: (id: string) => void;
}) {
  const { t } = useTranslation("locations");
  const [search, setSearch] = useKept("places.search", "");
  const [toggled, setToggled] = useKept<ReadonlySet<string> | undefined>(
    "places.open",
    undefined,
  );
  const [addingLabel, setAddingLabel] = useState<string>();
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

  const name = search.trim();
  const inside = places.find((place) => place.id === chosen);
  const isNamed = (place: TreePlace) => fold(place.name) === fold(name);
  const add = (key: string, label: string, parentId: string | null) => ({
    key,
    label,
    accent: true,
    busy: label === addingLabel,
    icon: <Plus aria-hidden size={16} className="shrink-0" />,
    choose: () => {
      setAddingLabel(label);
      void onCreate?.(name, parentId).finally(() =>
        setAddingLabel((now) => (now === label ? undefined : now)),
      );
    },
  });
  const adding: PickItem[] = [];
  if (onCreate && searching) {
    if (!places.some((place) => !place.parentId && isNamed(place))) {
      adding.push(add("add", t("addNamed", { name }), null));
    }
    if (
      inside &&
      !places.some((place) => place.parentId === inside.id && isNamed(place))
    ) {
      const label = t("addNamedIn", { name, place: inside.name });
      adding.push(add("add-inside", label, inside.id));
    }
  }
  const recent = (latest ?? [])
    .flatMap((id) => places.filter((p) => p.id === id && id !== chosen))
    .slice(0, 2);

  return (
    <PickList
      tree
      inline={inline}
      label={label}
      search={
        onCreate
          ? {
              label: t("findOrAdd"),
              value: search,
              onChange: setSearch,
              maxLength: 100,
            }
          : searchable
            ? { label: t("find"), value: search, onChange: setSearch }
            : undefined
      }
      above={
        !searching &&
        recent.length > 0 && (
          // biome-ignore lint/a11y/useSemanticElements: a group of buttons, not of form fields
          <div
            role="group"
            aria-label={t("latest")}
            className="flex shrink-0 flex-wrap gap-2 px-1"
          >
            {recent.map((place) => {
              const above = places.find((p) => p.id === place.parentId);
              return (
                <Pill
                  key={place.id}
                  aria-label={above && `${place.name}, ${above.name}`}
                  onClick={() => onChoose(place.id)}
                >
                  <History aria-hidden size={15} className="shrink-0" />
                  <span className="truncate">{place.name}</span>
                  {above && (
                    <span className="truncate text-ink-muted">
                      {above.name}
                    </span>
                  )}
                </Pill>
              );
            })}
          </div>
        )
      }
      groups={[
        {
          items: searching
            ? [...rows, ...adding]
            : [
                ...(none ? [extra({ ...none, id: "" })] : []),
                ...rows,
                ...(last ? [extra(last)] : []),
              ],
        },
      ]}
      empty={
        searching && rows.length + adding.length === 0
          ? t("noneFound")
          : undefined
      }
    />
  );
}
