import type { DetailKey } from "@hootshelf/core";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, StyleSheet, Text, View } from "react-native";
import type { BookDetail } from "../../data/library.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { callServer, errorCode, useErrorMessage } from "../server/call.ts";
import { AlertText } from "../shell/announce.tsx";
import { SecondaryButton } from "../shell/form-controls.tsx";
import { refreshCopy, useSyncState } from "../sync/refresh.ts";
import { type BookChange, detailStill } from "./book-details.ts";
import { sourceNames } from "./source-names.ts";

type Value = string | number | string[];

function useCatalogueError() {
  const { t } = useTranslation("books");
  const errorMessage = useErrorMessage();
  return (error: Error) => {
    const code = errorCode(error);
    if (code === "metadata_not_found") return t("update.notFound");
    if (code === "metadata_unavailable") return t("lookup.unavailable");
    return errorMessage(error);
  };
}

/** How a book differs from what the catalogues say, one value at a time. */
export function useCompare(book: BookDetail) {
  const [kept, setKept] = useState<readonly DetailKey[]>([]);
  const ask = useMutation({
    onMutate: () => setKept([]),
    mutationFn: () =>
      callServer((api) =>
        api.books[":id"].compare.$post({ param: { id: book.id } }),
      ),
  });
  const theirs = (ask.data?.theirs ?? {}) as Partial<Record<DetailKey, Value>>;

  /** What the catalogues have for a row that still holds what was compared. */
  const offer = (key: DetailKey): Value | undefined =>
    theirs[key] !== undefined &&
    !kept.includes(key) &&
    detailStill(book, key, ask.data?.mine as BookChange)
      ? theirs[key]
      : undefined;

  return {
    ask,
    offer,
    keep: (key: DetailKey) => setKept((keys) => [...keys, key]),
    sources: ask.data?.sources ?? [],
    differs: Object.keys(theirs).length > 0,
    differences: (Object.keys(theirs) as DetailKey[]).filter(
      (key) => offer(key) !== undefined,
    ).length,
  };
}

/** The button at the list's end, and what came of it. */
export function CompareButton({
  compare: { ask, differs, differences },
  disabled,
}: {
  compare: ReturnType<typeof useCompare>;
  disabled: boolean;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("books");
  const errorMessage = useCatalogueError();

  return (
    <View style={styles.end}>
      <SecondaryButton
        label={t("detail.compare.action")}
        symbol="arrow.clockwise"
        busy={ask.isPending}
        disabled={disabled}
        onPress={() => ask.mutate()}
      />
      {ask.isError && (
        <AlertText style={styles.failed}>{errorMessage(ask.error)}</AlertText>
      )}
      {ask.isSuccess && !differs && (
        <AlertText style={styles.text}>{t("detail.compare.same")}</AlertText>
      )}
      {differences > 0 && (
        <AlertText style={styles.text}>
          {t("detail.compare.differences", { count: differences })}
        </AlertText>
      )}
    </View>
  );
}

/** What an older server offers instead: everything at once, after a question. */
export function ReloadButton({
  bookId,
  disabled,
}: {
  bookId: string;
  disabled: boolean;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["books", "common"]);
  const errorMessage = useCatalogueError();
  const reload = useMutation({
    mutationFn: async () => {
      await callServer((api) =>
        api.books[":id"].lookup.$post({ param: { id: bookId } }),
      );
      await refreshCopy();
    },
  });
  // It replaces what people may have corrected by hand.
  const confirm = () =>
    Alert.alert(t("update.title"), t("update.text"), [
      { text: t("common:form.cancel"), style: "cancel" },
      { text: t("update.submit"), onPress: () => reload.mutate() },
    ]);

  return (
    <View style={styles.end}>
      <SecondaryButton
        label={t("update.action")}
        symbol="arrow.clockwise"
        busy={reload.isPending}
        disabled={disabled}
        onPress={confirm}
      />
      {reload.isError ? (
        <AlertText style={styles.failed}>
          {errorMessage(reload.error)}
        </AlertText>
      ) : (
        <Text style={styles.text}>{t("update.hint")}</Text>
      )}
    </View>
  );
}

/** Whether the server can compare, or only replace. */
export const useCanCompare = () => useSyncState().compareDetails;

/** "Open Library has 884", with what to do about it. */
export function CompareOffer({
  compare: { sources },
  value,
  onTake,
  onKeep,
}: {
  compare: ReturnType<typeof useCompare>;
  /** As the row would show it. */
  value: string;
  onTake: () => void;
  onKeep: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("books");
  const names = sourceNames(t, sources);

  return (
    <View style={styles.offer}>
      <Text style={styles.text}>
        {names.length === 1
          ? t("detail.compare.has", { source: names[0], value })
          : t("detail.compare.haveMany", { value })}
      </Text>
      <View style={styles.buttons}>
        <SecondaryButton label={t("detail.compare.take")} onPress={onTake} />
        <SecondaryButton label={t("detail.compare.keep")} onPress={onKeep} />
      </View>
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    end: { gap: 8 },
    text: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    failed: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "500",
      color: colors.danger,
    },
    offer: { gap: 6, paddingBottom: 10 },
    buttons: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  }),
);
