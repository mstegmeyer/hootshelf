import { useMutation } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, StyleSheet, Text } from "react-native";
import { listLocations } from "../../data/locations.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { callServer } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { ChoiceRow } from "../shell/choice-row.tsx";
import { PrimaryButton, TextButton } from "../shell/form-controls.tsx";
import { useCloseWhileOpen } from "../shell/only-while-open.ts";
import { RefusalText, SheetContent } from "../shell/sheet.tsx";
import { refresh, useServerReachable } from "../sync/refresh.ts";
import { useLocationError } from "./location-error.ts";
import { formatPath } from "./path.ts";
import { directChildCount, validTargets } from "./targets.ts";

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
    ...validTargets(locations, id).map((other) => ({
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
          <DangerButton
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
    ...validTargets(locations, id).map((other) => ({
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

function DangerButton({
  label,
  busy = false,
  disabled = false,
  onPress,
}: {
  label: string;
  busy?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.dangerButton,
        pressed && styles.dangerPressed,
        disabled && styles.dangerDisabled,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={colors.onAccent} />
      ) : (
        <Text style={styles.dangerLabel}>{label}</Text>
      )}
    </Pressable>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    body: { fontSize: 15, lineHeight: 22, color: colors.ink },
    hint: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
    dangerButton: {
      height: 50,
      marginTop: 4,
      borderRadius: 12,
      backgroundColor: colors.danger,
      alignItems: "center",
      justifyContent: "center",
    },
    dangerPressed: { opacity: 0.85 },
    dangerDisabled: { opacity: 0.6 },
    dangerLabel: { fontSize: 16, fontWeight: "600", color: colors.onAccent },
  }),
);
