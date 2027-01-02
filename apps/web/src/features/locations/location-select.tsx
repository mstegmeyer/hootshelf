import { formatPath, placesOutside } from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import { type Ref, useEffect, useRef } from "react";
import { PickerField } from "../../components/ui/picker";
import { useHeld } from "../../lib/held";
import { readLatest } from "./latest";
import { type NewPlace, useCreatePlace } from "./new-place";
import { PlaceList } from "./place-list";
import { locationsQuery } from "./queries";

/** Picks a location from the tree; its path stands under its name. */
export function LocationSelect({
  noneLabel,
  exclude,
  newPlace,
  value,
  onChange,
  ...field
}: {
  label: string;
  hideLabel?: boolean;
  /** Label of the empty choice; without it there is none. */
  noneLabel?: string;
  /** Leaves out this location and everything inside it. */
  exclude?: string;
  /** Where books go: it offers the latest places and adds new ones. */
  newPlace?: NewPlace;
  value: string;
  onChange: (locationId: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
  ref?: Ref<HTMLButtonElement>;
  className?: string;
}) {
  const { data: locations = [] } = useQuery(locationsQuery);
  const createPlace = useCreatePlace();
  const held = useHeld();
  const chosen = locations.find((node) => node.id === value);
  const above = chosen?.path.slice(0, -1) ?? [];
  useEffect(
    () => () => {
      if (newPlace) newPlace.current = undefined;
    },
    [newPlace],
  );
  // A place may be made long after "Add" was pressed, when other answers of
  // the same form have changed.
  const latestOnChange = useRef(onChange);
  latestOnChange.current = onChange;
  const choose = (id: string, close: () => void) => {
    if (newPlace) newPlace.current = undefined;
    latestOnChange.current(id);
    close();
  };
  const create = async (
    name: string,
    parentId: string | null,
    close: () => void,
  ) => {
    const made = createPlace(name, parentId);
    if (newPlace) newPlace.current = made;
    // Why it was refused is said by whoever makes it.
    const id = await made.catch(() => undefined);
    // Something else may have been chosen since.
    if (newPlace?.current !== made) return;
    if (id) choose(id, close);
    else newPlace.current = undefined;
  };
  return (
    <PickerField
      {...field}
      value={
        chosen ? (
          <>
            <span className="block truncate">{chosen.name}</span>
            {above.length > 0 && (
              <span className="block truncate text-ink-muted text-xs">
                {formatPath(above)}
              </span>
            )}
          </>
        ) : value ? null : (
          noneLabel
        )
      }
    >
      {(close) => (
        <PlaceList
          label={field.label}
          places={placesOutside(locations, exclude).filter(
            ({ id }) => !held.has(`place:${id}`),
          )}
          chosen={value}
          none={noneLabel ? { label: noneLabel } : undefined}
          latest={newPlace ? readLatest() : undefined}
          onCreate={
            newPlace
              ? (name, parentId) => create(name, parentId, close)
              : undefined
          }
          onChoose={(id) => choose(id, close)}
        />
      )}
    </PickerField>
  );
}
