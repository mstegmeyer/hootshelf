import { useMutation } from "@tanstack/react-query";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text } from "react-native";
import { takeAsSame, unscannedBooks } from "../../data/shelf-check.ts";
import { getToAdd, removeToAdd } from "../../data/to-add.ts";
import { localDb } from "../../local-db.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { addOnce, bookKey, isAdding } from "../add/adding.ts";
import { lookupIsbn, type Save, useAddBook } from "../books/add-book-flow.ts";
import { KnownBook } from "../books/add-question.tsx";
import { reportAdded } from "../books/added.ts";
import { ScannedBook } from "../books/candidate.tsx";
import { errorCode, useErrorMessage } from "../server/call.ts";
import {
  PrimaryButton,
  SecondaryButton,
  TextButton,
} from "../shell/form-controls.tsx";
import { readableColumn } from "../shell/layout.ts";
import { ModalScroll } from "../shell/modal-scroll.tsx";
import { useCloseWhileOpen } from "../shell/only-while-open.ts";
import { Problem } from "../shell/problem.tsx";
import { Toolbar } from "../shell/toolbar";
import { refreshCopy } from "../sync/refresh.ts";
import { toOwnership } from "./destination.ts";
import { FoundCard } from "./found-card.tsx";

/**
 * A book of the "To add" list looked up and shown as a live scan shows it,
 * with the choice made when it was scanned filled in. It leaves the list
 * once added or discarded; skipping a book the library has counts as
 * discarding it. With `isbn` and `locationId` instead of an `entry`, it is a
 * book found in the check of that place.
 */
export function ConfirmToAddSheet() {
  const styles = useThemed(themedStyles);
  const params = useLocalSearchParams<{
    entry?: string;
    isbn?: string;
    locationId?: string;
  }>();
  const { t } = useTranslation(["scan", "books", "shelf-check", "common"]);
  const errorMessage = useErrorMessage();
  const [entry] = useState(() =>
    params.entry ? getToAdd(localDb, Number(params.entry)) : null,
  );
  const isbn13 = entry?.isbn13 ?? params.isbn;
  const { locationId } = params;
  const [isAnother, setIsAnother] = useState(false);
  const [genreId, setGenreId] = useState<string | null>(null);
  const close = useCloseWhileOpen();
  const flow = useAddBook({
    initial: entry
      ? toOwnership(entry.destination)
      : locationId
        ? toOwnership({ kind: "library", locationId, format: null })
        : undefined,
    onAdded: ({ message }) => {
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
    if (isbn13) mutate(isbn13);
  }, [isbn13, mutate]);
  const unscanned = useLocalData((db) =>
    locationId ? unscannedBooks(db, locationId) : [],
  );

  if (!isbn13) return null;

  // Through the same door as the scanner's pile, which may be sending this
  // very book: it is added once.
  const send = (request: Save) => {
    if (!lookup.data || !flow.ready()) return;
    // Gone meanwhile: the pile has added it.
    if (entry && getToAdd(localDb, entry.seq)?.scannedAt !== entry.scannedAt) {
      close();
      return;
    }
    const key = bookKey(lookup.data);
    const underWay = isAdding(key);
    addOnce(key, () => flow.send(request), refreshCopy).then(
      () => {
        if (underWay) close();
      },
      // The card says why, from the flow.
      () => {},
    );
  };

  const discardButton = entry && (
    <TextButton
      label={t("toAdd.discard")}
      danger
      onPress={() => {
        removeToAdd(localDb, entry.seq);
        router.back();
      }}
    />
  );
  const tryAgain = (
    <SecondaryButton
      label={t("books:lookup.tryAgain")}
      onPress={() => mutate(isbn13)}
    />
  );
  const code = errorCode(lookup.error);

  const sameBooks =
    lookup.data?.matches.filter(({ book }) => unscanned.includes(book.id)) ??
    [];

  let content: ReactNode;
  if (lookup.data && locationId && sameBooks.length > 0 && !isAnother) {
    content = (
      <>
        <ScannedBook candidate={lookup.data} />
        {sameBooks.map(({ book }) => (
          <KnownBook
            key={book.id}
            bookId={book.id}
            title={t("books:same.title")}
          >
            <PrimaryButton
              label={t("shelf-check:isThis")}
              onPress={() => {
                takeAsSame(localDb, locationId, isbn13, book.id);
                router.back();
              }}
            />
          </KnownBook>
        ))}
        <TextButton
          label={t("shelf-check:addAnyway")}
          onPress={() => setIsAnother(true)}
        />
      </>
    );
  } else if (lookup.data) {
    content = (
      <FoundCard
        key={`${lookup.data.isbn13 ?? ""}:${lookup.data.title}:${lookup.data.matches.map((m) => m.book.id).join(",")}`}
        candidate={lookup.data}
        flow={{
          ...flow,
          create: (payload, cover) => send({ kind: "create", payload, cover }),
          addToMatch: (match, isbn13) => send({ kind: "match", match, isbn13 }),
        }}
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
              params: entry
                ? { entry: entry.seq }
                : { isbn: isbn13, locationId },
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
      <Stack.Screen options={{ title: t("offline.isbn", { isbn: isbn13 }) }} />
      <Toolbar placement="left">
        <Toolbar.Button onPress={() => router.back()}>
          {t("common:form.cancel")}
        </Toolbar.Button>
      </Toolbar>
      <ModalScroll contentContainerStyle={styles.content}>
        {content}
      </ModalScroll>
    </>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { ...readableColumn, padding: 20, gap: 14 },
    muted: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
  }),
);
