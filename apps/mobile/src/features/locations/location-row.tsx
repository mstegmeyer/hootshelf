import { formatPath } from "@hootshelf/core";
import { router } from "expo-router";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { listLocations } from "../../data/locations.ts";
import { useLocalData } from "../../use-local-data.ts";
import { ChoiceRow } from "../shell/choice-row.tsx";
import { useServerReachable } from "../sync/refresh.ts";
import {
  cancelLocationRequest,
  startLocationRequest,
} from "./location-handover.ts";

/**
 * Picks a location (or none), with "New place…" at the end to create a
 * missing one without leaving the sheet.
 */
export function LocationRow({
  label,
  noneLabel,
  value,
  onChange,
}: {
  label: string;
  noneLabel: string;
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const { t } = useTranslation(["locations", "sync"]);
  const locations = useLocalData(listLocations);
  const reachable = useServerReachable();
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const pendingRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    return () => cancelLocationRequest(pendingRef.current);
  }, []);

  const createLocation = () => {
    const request = startLocationRequest((id) => {
      pendingRef.current = undefined;
      onChangeRef.current(id);
    });
    pendingRef.current = request;
    router.push({ pathname: "/location", params: { request } });
  };

  return (
    <ChoiceRow
      label={label}
      value={value}
      choices={[
        { value: null, label: noneLabel },
        ...locations.map((node) => ({
          value: node.id,
          label: formatPath(node.path),
        })),
      ]}
      onChange={onChange}
      menuMessage={reachable ? undefined : t("sync:needsServer")}
      extraActions={[
        {
          label: t("newPlace"),
          disabled: !reachable,
          onPress: createLocation,
        },
      ]}
    />
  );
}
