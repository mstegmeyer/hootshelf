import { formatPath, placesOutside } from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import type { Ref } from "react";
import { PickerField } from "../../components/ui/picker";
import { readLatest } from "./latest";
import { useCreatePlace } from "./new-place";
import { PlaceList } from "./place-list";
import { locationsQuery } from "./queries";

/** Picks a location from the tree; its path stands under its name. */
export function LocationSelect({
  noneLabel,
  exclude,
  forBooks,
  value,
  onChange,
  ...field
}: {
  label: string;
  hideLabel?: boolean;
  /** Label of the empty choice. */
  noneLabel: string;
  /** Leaves out this location and everything inside it. */
  exclude?: string;
  /** Where books go: it offers the latest places and adds new ones. */
  forBooks?: boolean;
  value: string;
  onChange: (locationId: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
  ref?: Ref<HTMLButtonElement>;
  className?: string;
}) {
  const { data: locations = [] } = useQuery(locationsQuery);
  const createPlace = useCreatePlace();
  const chosen = locations.find((node) => node.id === value);
  const above = chosen?.path.slice(0, -1) ?? [];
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
          places={placesOutside(locations, exclude)}
          chosen={value}
          none={{ label: noneLabel }}
          latest={forBooks ? readLatest() : undefined}
          onCreate={forBooks ? createPlace : undefined}
          onChoose={(id) => {
            onChange(id);
            close();
          }}
        />
      )}
    </PickerField>
  );
}
