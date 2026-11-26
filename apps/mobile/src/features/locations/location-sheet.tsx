import { useMutation } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { listLocations } from "../../data/locations.ts";
import { useLocalData } from "../../use-local-data.ts";
import { Field, PrimaryButton, TextButton } from "../connect/form-controls.tsx";
import { callServer, errorCode, useErrorMessage } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { ChoiceRow } from "../shell/choice-row.tsx";
import { RefusalText, SheetContent } from "../shell/sheet.tsx";
import { refresh, useServerReachable } from "../sync/refresh.ts";
import { formatPath } from "./path.ts";

/**
 * "Add a location" at the top or, with `parentId`, inside another; with `id`
 * the name and the location it lies in, as the web's panel.
 */
export function LocationSheet() {
  const { id, parentId } = useLocalSearchParams<{
    id?: string;
    parentId?: string;
  }>();
  const { t } = useTranslation(["locations", "common"]);
  const errorMessage = useErrorMessage();
  const reachable = useServerReachable();
  const locations = useLocalData(listLocations);
  const node = locations.find((other) => other.id === id);
  const parent = locations.find((other) => other.id === parentId);
  const [name, setName] = useState(node?.name ?? "");
  const [inside, setInside] = useState(node?.parentId ?? null);

  // A place cannot be moved into itself or anything inside it.
  const excluded = new Set(id ? [id] : []);
  for (const other of locations) {
    if (other.parentId && excluded.has(other.parentId)) excluded.add(other.id);
  }

  const save = useMutation({
    mutationFn: async () => {
      if (id) {
        await callServer((api) =>
          api.locations[":id"].$patch({
            param: { id },
            json: { name, parentId: inside },
          }),
        );
      } else {
        await callServer((api) =>
          api.locations.$post({ json: { name, parentId } }),
        );
      }
      await refresh();
    },
    onSuccess: () => router.back(),
  });

  return (
    <SheetContent
      title={
        id
          ? t("editTitle", { name: node?.name ?? "" })
          : parent
            ? t("addInsideTitle", { name: parent.name })
            : t("addTitle")
      }
      footer={
        <>
          {!reachable && <NeedsServerHint />}
          <RefusalText
            message={
              save.error
                ? errorCode(save.error) === "location_cycle"
                  ? t("cycle")
                  : errorMessage(save.error)
                : null
            }
          />
          <PrimaryButton
            label={id ? t("save") : t("addSubmit")}
            busy={save.isPending}
            disabled={!name.trim() || !reachable}
            onPress={() => save.mutate()}
          />
          <TextButton
            label={t("common:form.cancel")}
            onPress={() => router.back()}
          />
        </>
      }
    >
      <Field
        label={t("name")}
        value={name}
        onChangeText={setName}
        maxLength={100}
        autoComplete="off"
        autoFocus={!id}
      />
      {id && (
        <ChoiceRow
          label={t("inside")}
          value={inside}
          choices={[
            { value: null, label: t("topLevel") },
            ...locations
              .filter((other) => !excluded.has(other.id))
              .map((other) => ({
                value: other.id,
                label: formatPath(other.path),
              })),
          ]}
          onChange={setInside}
        />
      )}
    </SheetContent>
  );
}
