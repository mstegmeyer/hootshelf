import { formatPath, placesOutside } from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import type { ComponentProps } from "react";
import { Select, SelectField } from "../../components/ui/select";
import { locationsQuery } from "./queries";

type Props = Omit<ComponentProps<"select">, "children"> & {
  /** Label of the empty choice; without it a location must be picked. */
  noneLabel?: string;
  /** Leaves out this location and everything inside it. */
  exclude?: string;
};

/** Picks a location by its full path. Shows a label when `label` is given. */
export function LocationSelect({
  noneLabel,
  exclude,
  label,
  ...props
}: Props & { label?: string }) {
  const { data: locations = [] } = useQuery(locationsQuery);
  const options = (
    <>
      {noneLabel !== undefined && <option value="">{noneLabel}</option>}
      {placesOutside(locations, exclude).map((node) => (
        <option key={node.id} value={node.id}>
          {formatPath(node.path)}
        </option>
      ))}
    </>
  );
  return label ? (
    <SelectField label={label} {...props}>
      {options}
    </SelectField>
  ) : (
    <Select {...props}>{options}</Select>
  );
}
