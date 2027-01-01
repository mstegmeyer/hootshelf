import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text } from "react-native";
import { listLocations } from "../../data/locations.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import {
  cancelLocationRequest,
  startLocationRequest,
} from "../locations/location-handover.ts";
import { NoFold, PlaceTree } from "../locations/place-tree.tsx";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { ListRow } from "../shell/list-row.tsx";
import { type PickRequest, placesToPick } from "../shell/picker-handover.ts";
import { PlatformSymbol } from "../shell/symbol.tsx";
import { useServerReachable } from "../sync/refresh.ts";
import { PickFrame } from "./pick-frame.tsx";

export function PlacePicker({
  request,
  answer,
}: {
  request: PickRequest & { kind: "place" };
  /** Runs `deliver` unless the opener is gone. */
  answer: (deliver: () => void) => void;
}) {
  const { t } = useTranslation("locations");
  const places = placesToPick(useLocalData(listLocations), request);
  const [search, setSearch] = useState("");
  const searching = search.trim() !== "";
  const choose = (id: string | null) => {
    answer(() => request.onPick(id));
    router.back();
  };

  return (
    <PickFrame
      title={request.title}
      subtitle={request.subtitle}
      findLabel={t("find")}
      onSearch={setSearch}
      footer={
        request.allowNew && (
          <NewPlace
            onCreated={(id) => answer(() => request.onPick(id))}
            label={t("newPlace")}
          />
        )
      }
    >
      {request.noneLabel !== undefined && !searching && (
        <ListRow
          label={request.noneLabel}
          selected={request.value === null}
          aside={<NoFold />}
          onPress={() => choose(null)}
        />
      )}
      <PlaceTree
        places={places}
        value={request.value}
        search={search}
        unfolded={request.within !== undefined}
        onChoose={choose}
      />
    </PickFrame>
  );
}

/** Creates a place and closes the picker with it chosen. */
function NewPlace({
  label,
  onCreated,
}: {
  label: string;
  onCreated: (id: string) => void;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const reachable = useServerReachable();
  const location = useRef<string | undefined>(undefined);
  const created = useRef(false);
  useEffect(() => () => cancelLocationRequest(location.current), []);
  // The place's sheet is still on top when the new place arrives.
  useFocusEffect(
    useCallback(() => {
      if (created.current) router.back();
    }, []),
  );

  const create = () => {
    location.current = startLocationRequest((id) => {
      created.current = true;
      onCreated(id);
    });
    router.push({
      pathname: "/location",
      params: { request: location.current },
    });
  };

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: !reachable }}
        disabled={!reachable}
        onPress={create}
        style={({ pressed }) => [
          styles.button,
          pressed && styles.pressed,
          !reachable && styles.disabled,
        ]}
      >
        <PlatformSymbol name="plus" size={18} color={colors.accent} />
        <Text style={styles.label}>{label}</Text>
      </Pressable>
      {!reachable && <NeedsServerHint />}
    </>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    button: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      minHeight: 48,
    },
    pressed: { opacity: 0.5 },
    disabled: { opacity: 0.5 },
    label: { fontSize: 16, fontWeight: "600", color: colors.accent },
  }),
);
