import { useMutation } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { listLocations } from "../../data/locations.ts";
import { useLocalData } from "../../use-local-data.ts";
import { callServer } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { ChoiceRow } from "../shell/choice-row.tsx";
import { Field, PrimaryButton, TextButton } from "../shell/form-controls.tsx";
import { useCloseWhileOpen } from "../shell/only-while-open.ts";
import { RefusalText, SheetContent } from "../shell/sheet.tsx";
import { refresh, useServerReachable } from "../sync/refresh.ts";
import { useLocationError } from "./location-error.ts";
import {
  cancelLocationRequest,
  completeLocationRequest,
} from "./location-handover.ts";
import { formatPath } from "./path.ts";
import { validTargets } from "./targets.ts";

/**
 * "Add a location" (choosing where it goes unless a fixed `parentId` is given);
 * with `id`, renames or moves it, as the web's panel. When opened with a
 * `request` token from a location picker, hands the new location's id back
 * after refreshing the local copy.
 */
export function LocationSheet() {
  const { id, parentId, request } = useLocalSearchParams<{
    id?: string;
    parentId?: string;
    request?: string;
  }>();
  const { t } = useTranslation(["locations", "common"]);
  const locationError = useLocationError();
  const reachable = useServerReachable();
  const locations = useLocalData(listLocations);
  const node = locations.find((other) => other.id === id);
  const parent = locations.find((other) => other.id === parentId);
  const [name, setName] = useState(node?.name ?? "");
  const [inside, setInside] = useState(node?.parentId ?? null);

  useEffect(() => {
    return () => cancelLocationRequest(request);
  }, [request]);

  // A place cannot be moved into itself or anything inside it.
  const targets = validTargets(locations, id);

  const close = useCloseWhileOpen();
  const save = useMutation({
    mutationFn: async () => {
      if (id) {
        await callServer((api) =>
          api.locations[":id"].$patch({
            param: { id },
            json: { name, parentId: inside },
          }),
        );
        await refresh();
        return undefined;
      }
      const created = await callServer((api) =>
        api.locations.$post({
          json: { name, parentId: parentId ?? inside },
        }),
      );
      await refresh();
      return created.id;
    },
    onSuccess: (createdId) => {
      if (createdId) completeLocationRequest(request, createdId);
      close();
    },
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
            message={save.error ? locationError(save.error) : null}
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
      {!parentId && (
        <ChoiceRow
          label={t("inside")}
          value={inside}
          choices={[
            { value: null, label: id ? t("topLevel") : t("nowhere") },
            ...targets.map((other) => ({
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
