import { formatPath } from "@hootshelf/core";
import { useRef } from "react";
import { listLocations } from "../../data/locations.ts";
import { useLocalData } from "../../use-local-data.ts";
import { PickerRow } from "../shell/picker-row.tsx";
import { usePickSheet } from "../shell/use-pick-sheet.ts";

/** A place (or none), picked from the tree of places. */
export function LocationRow({
  label,
  noneLabel,
  value,
  onChange,
  exclude,
  allowNew = false,
}: {
  label: string;
  /** Without it, "none" cannot be chosen. */
  noneLabel?: string;
  value: string | null;
  onChange: (value: string | null) => void;
  /** A place that cannot be chosen, nor any inside it. */
  exclude?: string;
  /** Offers to create a missing place without leaving the sheet. */
  allowNew?: boolean;
}) {
  const place = useLocalData(listLocations).find((node) => node.id === value);
  const pick = usePickSheet();
  // A new place arrives after the form may have changed.
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  return (
    <PickerRow
      label={label}
      value={place?.name ?? noneLabel ?? ""}
      detail={place && formatPath(place.path.slice(0, -1))}
      onPress={() =>
        pick({
          kind: "place",
          title: label,
          value,
          noneLabel,
          exclude,
          allowNew,
          onPick: (id) => onChangeRef.current(id),
        })
      }
    />
  );
}
