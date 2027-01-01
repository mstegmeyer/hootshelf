import { fold } from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, StyleSheet } from "react-native";
import {
  lookupIsbn,
  searchCatalogues,
  useAddBook,
} from "../books/add-book-flow.ts";
import { AddBookSheet } from "../books/add-book-sheet.tsx";
import { KeepForLater } from "../scan/offline-isbn.tsx";
import { Unreachable } from "../server/call.ts";
import { readableColumn } from "../shell/layout.ts";
import { ModalScroll } from "../shell/modal-scroll.tsx";
import { Toolbar } from "../shell/toolbar";
import { AddCard } from "./add-card.tsx";
import { handedCandidate } from "./open-add-card.ts";

type Params = {
  card?: string;
  lookupIsbn?: string;
  title?: string;
  tab?: string;
  entry?: string;
  own?: string;
  locationId?: string;
};

/**
 * The card for a book that is found: handed over by `openAddCard`, or looked up
 * by `lookupIsbn` or `title`. Everything else, and a book no catalogue finds,
 * is the sheet's.
 */
export function AddScreen() {
  const params = useLocalSearchParams<Params>();
  const [handed] = useState(() =>
    params.card ? handedCandidate() : undefined,
  );
  if (handed) {
    return (
      <AddCard
        candidate={handed}
        own={params.own}
        locationId={params.locationId}
      />
    );
  }
  if ((params.lookupIsbn || params.title) && !params.tab && !params.entry) {
    return <LookedUp {...params} />;
  }
  return <AddBookSheet />;
}

function LookedUp({ lookupIsbn: isbn, title = "", own, locationId }: Params) {
  const { t } = useTranslation(["books", "common", "find"]);
  const found = useQuery({
    queryKey: ["add-card", isbn, title],
    queryFn: async () => {
      if (isbn) return lookupIsbn(isbn);
      const results = await searchCatalogues(title);
      return results.find((c) => fold(c.title) === fold(title)) ?? null;
    },
    retry: false,
    // What the household has of it changes with every add.
    gcTime: 0,
  });
  if (found.data) {
    return <AddCard candidate={found.data} own={own} locationId={locationId} />;
  }
  const offline = isbn && found.error instanceof Unreachable;
  if (!found.isPending && !offline) return <AddBookSheet />;
  return (
    <>
      <Stack.Screen options={{ title: t("add.title") }} />
      <Toolbar placement="left">
        <Toolbar.Button onPress={() => router.back()}>
          {t("common:form.cancel")}
        </Toolbar.Button>
      </Toolbar>
      <ModalScroll contentContainerStyle={styles.content}>
        {offline ? <Keep isbn13={isbn} /> : <ActivityIndicator />}
      </ModalScroll>
    </>
  );
}

/** An ISBN can wait for the server on the "To add" list. */
function Keep({ isbn13 }: { isbn13: string }) {
  const { t } = useTranslation("find");
  const flow = useAddBook({ onAdded: () => {} });
  return (
    <KeepForLater
      isbn13={isbn13}
      flow={flow}
      keepLabel={t("keep")}
      onDone={() => router.back()}
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 16, ...readableColumn },
});
