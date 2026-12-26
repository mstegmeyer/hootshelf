import { formatPath, placesOutside } from "@hootshelf/core";
import { useMutation } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text } from "react-native";
import { listLocations } from "../../data/locations.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { callServer } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { ChoiceRow } from "../shell/choice-row.tsx";
import { PrimaryButton, TextButton } from "../shell/form-controls.tsx";
import { useCloseWhileOpen } from "../shell/only-while-open.ts";
import { RefusalText, SheetContent } from "../shell/sheet.tsx";
import { refresh, useServerReachable } from "../sync/refresh.ts";
import { useLocationError } from "./location-error.ts";
import { directChildCount } from "./targets.ts";

/**
 * Deletes a location that still holds books or other locations, moving its
 * contents to the chosen target (defaulting to its parent, or "No location").
 */
export function DeleteLocationSheet() {
  const styles = useThemed(themedStyles);
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation(["locations", "common"]);
  const locationError = useLocationError();
  const reachable = useServerReachable();
  const locations = useLocalData(listLocations);
  const node = locations.find((other) => other.id === id);
  const childCount = directChildCount(locations, id);
  const bookCount = node?.bookCount ?? 0;
  const holds = bookCount > 0 || childCount > 0;
  const [target, setTarget] = useState<string | null>(node?.parentId ?? null);

  const choices = [
    { value: null, label: t("noLocation") },
    ...placesOutside(locations, id).map((other) => ({
      value: other.id,
      label: formatPath(other.path),
    })),
  ];

  const books = t("bookCount", { count: bookCount });
  const childLocations = t("locationCount", { count: childCount });
  const contents =
    bookCount > 0 && childCount > 0
      ? t("contentsBoth", { books, locations: childLocations })
      : bookCount > 0
        ? books
        : childLocations;

  const close = useCloseWhileOpen();
  const remove = useMutation({
    mutationFn: async () => {
      await callServer((api) =>
        api.locations[":id"].$delete({
          param: { id },
          query: holds ? { moveContentsTo: target ?? "nowhere" } : {},
        }),
      );
      await refresh();
    },
    onSuccess: close,
  });

  return (
    <SheetContent
      title={t("deleteTitle", { name: node?.name ?? "" })}
      footer={
        <>
          {!reachable && <NeedsServerHint />}
          <RefusalText
            message={remove.error ? locationError(remove.error) : null}
          />
          <PrimaryButton
            danger
            label={t("deleteSubmit")}
            busy={remove.isPending}
            disabled={!reachable || !node}
            onPress={() => remove.mutate()}
          />
          <TextButton
            label={t("common:form.cancel")}
            onPress={() => router.back()}
          />
        </>
      }
    >
      {holds ? (
        <ChoiceRow
          label={t("deleteMoveTo", { contents })}
          value={target}
          choices={choices}
          onChange={setTarget}
        />
      ) : (
        <Text style={styles.body}>{t("deleteText")}</Text>
      )}
    </SheetContent>
  );
}

/**
 * Moves every book standing directly in a location to another location (or
 * "No location"), leaving any locations inside it untouched.
 */
export function MoveLocationBooksSheet() {
  const styles = useThemed(themedStyles);
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation(["locations", "common"]);
  const locationError = useLocationError();
  const reachable = useServerReachable();
  const locations = useLocalData(listLocations);
  const node = locations.find((other) => other.id === id);
  const hasChildren = directChildCount(locations, id) > 0;
  const [target, setTarget] = useState<string | null>(node?.parentId ?? null);

  const choices = [
    { value: null, label: t("noLocation") },
    ...placesOutside(locations, id).map((other) => ({
      value: other.id,
      label: formatPath(other.path),
    })),
  ];

  const close = useCloseWhileOpen();
  const move = useMutation({
    mutationFn: async () => {
      await callServer((api) =>
        api.locations[":id"]["move-books"].$post({
          param: { id },
          json: { to: target },
        }),
      );
      await refresh();
    },
    onSuccess: close,
  });

  return (
    <SheetContent
      title={t("moveBooksTitle", { name: node?.name ?? "" })}
      footer={
        <>
          {!reachable && <NeedsServerHint />}
          <RefusalText
            message={move.error ? locationError(move.error) : null}
          />
          <PrimaryButton
            label={t("moveBooksSubmit")}
            busy={move.isPending}
            disabled={!reachable || !node}
            onPress={() => move.mutate()}
          />
          <TextButton
            label={t("common:form.cancel")}
            onPress={() => router.back()}
          />
        </>
      }
    >
      <ChoiceRow
        label={t("moveBooksTo")}
        value={target}
        choices={choices}
        onChange={setTarget}
      />
      {hasChildren && <Text style={styles.hint}>{t("moveBooksChildren")}</Text>}
    </SheetContent>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    body: { fontSize: 15, lineHeight: 22, color: colors.ink },
    hint: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  }),
);
