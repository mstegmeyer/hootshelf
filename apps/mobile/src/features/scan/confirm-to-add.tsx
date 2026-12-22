import { useMutation } from "@tanstack/react-query";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, Text } from "react-native";
import { getToAdd, removeToAdd } from "../../data/to-add.ts";
import { localDb } from "../../local-db.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { lookupIsbn, useAddBook } from "../books/add-book-flow.ts";
import { reportAdded } from "../books/added.ts";
import { errorCode, useErrorMessage } from "../server/call.ts";
import { SecondaryButton, TextButton } from "../shell/form-controls.tsx";
import { readableColumn } from "../shell/layout.ts";
import { useCloseWhileOpen } from "../shell/only-while-open.ts";
import { Problem } from "../shell/problem.tsx";
import { Toolbar } from "../shell/toolbar";
import { toOwnership } from "./destination.ts";
import { FoundCard } from "./found-card.tsx";

/**
 * A book of the "To add" list looked up and shown as a live scan shows it,
 * with the choice made when it was scanned filled in. It leaves the list
 * once added or discarded; skipping a book the library has counts as
 * discarding it.
 */
export function ConfirmToAddSheet() {
  const styles = useThemed(themedStyles);
  const params = useLocalSearchParams<{ entry: string }>();
  const { t } = useTranslation(["scan", "books", "common"]);
  const errorMessage = useErrorMessage();
  const [entry] = useState(() => getToAdd(localDb, Number(params.entry)));
  const [genreId, setGenreId] = useState<string | null>(null);
  const close = useCloseWhileOpen();
  const flow = useAddBook({
    initial: entry ? toOwnership(entry.destination) : undefined,
    onAdded: (message) => {
      reportAdded(message);
      if (entry) removeToAdd(localDb, entry.seq);
      close();
    },
  });
  const lookup = useMutation({
    mutationFn: lookupIsbn,
    onSuccess: (found) => setGenreId(found.genreId),
  });
  const { mutate } = lookup;

  useEffect(() => {
    if (entry) mutate(entry.isbn13);
  }, [entry, mutate]);

  if (!entry) return null;

  const discard = () => {
    removeToAdd(localDb, entry.seq);
    router.back();
  };
  const discardButton = (
    <TextButton label={t("toAdd.discard")} danger onPress={discard} />
  );
  const tryAgain = (
    <SecondaryButton
      label={t("books:lookup.tryAgain")}
      onPress={() => mutate(entry.isbn13)}
    />
  );
  const code = errorCode(lookup.error);

  let content: ReactNode;
  if (lookup.data) {
    content = (
      <FoundCard
        key={`${lookup.data.isbn13 ?? ""}:${lookup.data.title}:${lookup.data.matches.map((m) => m.book.id).join(",")}`}
        candidate={lookup.data}
        flow={flow}
        genreId={genreId}
        onGenreChange={setGenreId}
        addLabel={t("books:add.submit")}
      >
        {discardButton}
      </FoundCard>
    );
  } else if (lookup.isPending) {
    content = <Text style={styles.muted}>{t("books:lookup.searching")}</Text>;
  } else if (code === "metadata_not_found") {
    content = (
      <Problem text={t("books:lookup.notFound")}>
        <SecondaryButton
          label={t("enterByHand")}
          onPress={() =>
            router.replace({
              pathname: "/add-book",
              params: { entry: entry.seq },
            })
          }
        />
        {discardButton}
      </Problem>
    );
  } else if (code === "metadata_unavailable") {
    content = (
      <Problem text={t("books:lookup.unavailable")}>{tryAgain}</Problem>
    );
  } else if (lookup.error) {
    content = <Problem text={errorMessage(lookup.error)}>{tryAgain}</Problem>;
  }

  return (
    <>
      <Stack.Screen
        options={{ title: t("offline.isbn", { isbn: entry.isbn13 }) }}
      />
      <Toolbar placement="left">
        <Toolbar.Button onPress={() => router.back()}>
          {t("common:form.cancel")}
        </Toolbar.Button>
      </Toolbar>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        {content}
      </ScrollView>
    </>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { ...readableColumn, padding: 20, paddingBottom: 32, gap: 14 },
    muted: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
  }),
);
