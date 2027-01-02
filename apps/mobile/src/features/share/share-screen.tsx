import { parseSharedBook } from "@hootshelf/core";
import { useMutation } from "@tanstack/react-query";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native";
import { bookIdForIsbn } from "../../data/to-add.ts";
import { localDb } from "../../local-db.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { AddCard } from "../add/add-card.tsx";
import { Card, ToFind } from "../add/add-screen.tsx";
import { EditionHits } from "../add/edition-choice.tsx";
import { Searching } from "../add/waiting.tsx";
import {
  type Candidate,
  lookupIsbn,
  resolveBookUrl,
  searchCatalogues,
  useAddBook,
} from "../books/add-book-flow.ts";
import { checkServer } from "../connect/server.ts";
import { KeepForLater, KnownOffline } from "../scan/offline-isbn.tsx";
import { errorCode, Unreachable, useErrorMessage } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { getSession } from "../session/session.ts";
import { AlertText } from "../shell/announce.tsx";
import { SecondaryButton, TextButton } from "../shell/form-controls.tsx";
import { readableColumn } from "../shell/layout.ts";
import { ModalScroll } from "../shell/modal-scroll.tsx";
import { Problem } from "../shell/problem.tsx";
import { Toolbar } from "../shell/toolbar";
import { refresh, useServerReachable } from "../sync/refresh.ts";
import { byHandAfter, type Looked, searchUnreachable } from "./share-rules.ts";

const own = "wishlist";

type Mode =
  | { kind: "resolving" }
  | { kind: "isbn"; isbn13: string }
  | { kind: "search" }
  | { kind: "keep"; isbn13: string }
  | { kind: "offline-no-isbn" }
  | { kind: "find" }
  | { kind: "nothing" }
  | ReturnType<typeof byHandAfter>;

/** The words go along with what they are asked for after. */
type Search = { words: string; looked?: Looked };

/**
 * Throws `Unreachable` when a server the last sync did not find is still not
 * there. The short check comes before a lookup because away from home a server
 * that stays silent would keep the request waiting for about a minute.
 */
async function checkAgain() {
  const check = await checkServer(getSession().server ?? "");
  if (!check.found && check.problem === "unreachable") throw new Unreachable();
}

function closeShare() {
  if (router.canGoBack()) router.back();
  else router.replace("/");
}

/**
 * Handles books shared from outside Hootshelf via `hootshelf://share`: finds the
 * book behind an ISBN, a link (such as a Thalia or Amazon short link, which the
 * server inspects) or a title, and then is the card to put it on the wishlist.
 */
export function ShareScreen() {
  const params = useLocalSearchParams<{
    url?: string;
    text?: string;
    title?: string;
  }>();
  const key = `${params.url ?? ""}\n${params.text ?? ""}\n${params.title ?? ""}`;
  return (
    <ShareContent
      key={key}
      url={params.url}
      text={params.text}
      title={params.title}
    />
  );
}

function ShareContent({
  url,
  text,
  title,
}: {
  url?: string;
  text?: string;
  title?: string;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["share", "books", "common", "scan"]);
  const reachable = useServerReachable();
  const errorMessage = useErrorMessage();
  const [parsed] = useState(() => parseSharedBook({ url, text, title }));
  const [query, setQuery] = useState(parsed.query ?? "");
  const [looked, setLooked] = useState<Looked>();
  const [mode, setMode] = useState<Mode>(() => {
    if (parsed.isbn13) return { kind: "isbn", isbn13: parsed.isbn13 };
    if (parsed.url) return { kind: "resolving" };
    if (parsed.query) return { kind: "search" };
    return { kind: "nothing" };
  });
  const [chosen, setChosen] = useState<Candidate>();

  const flow = useAddBook({
    initial: {
      kind: "reading-list",
      locationId: null,
      format: null,
      person: null,
    },
    onAdded: () => {},
  });

  const titleSearch = useMutation({
    mutationFn: async ({ words }: Search) => {
      if (!reachable) await checkAgain();
      return searchCatalogues(words);
    },
    onSuccess: (found, { looked }) => {
      if (found.length === 0) setMode(byHandAfter(looked));
      else {
        // One that the ISBN's own card was wrong about is listed, not opened.
        const wasShown = looked && !looked.unknown;
        setChosen(found.length === 1 && !wasShown ? found[0] : undefined);
      }
    },
    onError: (error, { looked }) => {
      if (error instanceof Unreachable) {
        titleSearch.reset();
        setMode(searchUnreachable(looked));
      }
    },
  });

  const search = (words: string, after?: Looked) => {
    setQuery(words);
    setLooked(after);
    setChosen(undefined);
    setMode({ kind: "search" });
    titleSearch.mutate({ words, looked: after });
  };

  const isbnLookup = useMutation({
    mutationFn: async ({ isbn13 }: { isbn13: string; words: string }) => {
      if (!reachable) await checkAgain();
      return lookupIsbn(isbn13);
    },
    onError: (error, { isbn13, words }) => {
      const unknown = { isbn13, unknown: true };
      if (error instanceof Unreachable) {
        isbnLookup.reset();
        setMode({ kind: "keep", isbn13 });
      } else if (errorCode(error) === "metadata_not_found") {
        if (words) search(words, unknown);
        else setMode(byHandAfter(unknown));
      }
    },
  });

  const urlLookup = useMutation({
    mutationFn: async (link: string) => {
      if (!reachable) await checkAgain();
      return resolveBookUrl(link);
    },
    onSuccess: (resolved) => {
      const words = resolved.query ?? parsed.query ?? "";
      if (resolved.isbn13) {
        setQuery(words);
        setMode({ kind: "isbn", isbn13: resolved.isbn13 });
        isbnLookup.mutate({ isbn13: resolved.isbn13, words });
      } else if (words) search(words);
      else setMode({ kind: "nothing" });
    },
    onError: (error) => {
      if (error instanceof Unreachable) setMode({ kind: "offline-no-isbn" });
      else if (parsed.query) search(parsed.query);
      else setMode({ kind: "nothing" });
    },
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: run once per shared payload
  useEffect(() => {
    refresh();
    if (parsed.isbn13) {
      isbnLookup.mutate({ isbn13: parsed.isbn13, words: query });
    } else if (parsed.url) urlLookup.mutate(parsed.url);
    else if (parsed.query) titleSearch.mutate({ words: parsed.query });
  }, []);

  const handCard = (isbn13?: string, notice?: string) => (
    <AddCard
      key="by-hand"
      start={{
        byHand: { title: query, isbns: isbn13 ? [isbn13] : undefined },
      }}
      notice={notice}
      own={own}
      onClose={closeShare}
    />
  );
  const card = (found: Candidate, onNotRight: () => void) => (
    <Card
      key={`${found.isbn13 ?? ""}:${found.title}`}
      found={found}
      own={own}
      onNotRight={onNotRight}
      onClose={closeShare}
    />
  );

  let content: ReactNode;
  if (mode.kind === "find") {
    return <ToFind own={own} q={query} />;
  } else if (mode.kind === "keep") {
    const bookId = bookIdForIsbn(localDb, mode.isbn13);
    content = (
      <>
        <AlertText style={styles.text}>{t("common:errors.network")}</AlertText>
        {bookId ? (
          <KnownOffline bookId={bookId} />
        ) : (
          <KeepForLater
            isbn13={mode.isbn13}
            flow={flow}
            keepLabel={t("offlineKeep")}
            onDone={closeShare}
          />
        )}
      </>
    );
  } else if (mode.kind === "by-hand") {
    return handCard(
      mode.isbn13,
      mode.unknown && mode.isbn13
        ? t("isbnNotFound", { isbn: mode.isbn13 })
        : undefined,
    );
  } else if (mode.kind === "nothing") {
    return handCard(undefined, t("nothingUsable"));
  } else if (mode.kind === "resolving") {
    content = <Searching text={t("checkingLink")} />;
  } else if (mode.kind === "isbn") {
    if (isbnLookup.data) {
      const found = { isbn13: mode.isbn13, unknown: false };
      return card(isbnLookup.data, () => {
        isbnLookup.reset();
        if (query) search(query, found);
        else setMode(byHandAfter(found));
      });
    }
    if (isbnLookup.error) {
      const unavailable =
        errorCode(isbnLookup.error) === "metadata_unavailable";
      content = (
        <Problem
          text={
            unavailable
              ? t("books:lookup.unavailable")
              : errorMessage(isbnLookup.error)
          }
        >
          <SecondaryButton
            label={t("books:lookup.tryAgain")}
            onPress={() =>
              isbnLookup.mutate({ isbn13: mode.isbn13, words: query })
            }
          />
          <SecondaryButton
            label={t("scan:enterByHand")}
            onPress={() =>
              setMode(byHandAfter({ isbn13: mode.isbn13, unknown: false }))
            }
          />
        </Problem>
      );
    } else {
      content = <Searching text={t("books:lookup.searching")} />;
    }
  } else if (mode.kind === "search") {
    const hits = titleSearch.data ?? [];
    const typeIt = () => setMode(byHandAfter(looked));
    if (chosen) {
      return card(chosen, () => setChosen(undefined));
    }
    if (titleSearch.error) {
      content = (
        <Problem
          text={
            errorCode(titleSearch.error) === "metadata_unavailable"
              ? t("books:lookup.unavailable")
              : errorMessage(titleSearch.error)
          }
        >
          <SecondaryButton
            label={t("books:lookup.tryAgain")}
            onPress={() => titleSearch.mutate({ words: query, looked })}
          />
          <SecondaryButton label={t("scan:enterByHand")} onPress={typeIt} />
        </Problem>
      );
    } else if (hits.length > 0) {
      content = (
        <>
          <EditionHits candidates={hits} onChoose={setChosen} />
          {/* Find takes other words. */}
          <TextButton
            label={t("books:lookup.notRight")}
            onPress={() => setMode({ kind: "find" })}
          />
          <TextButton label={t("scan:enterByHand")} onPress={typeIt} />
        </>
      );
    } else {
      content = <Searching text={t("books:lookup.searching")} />;
    }
  } else {
    content = (
      <Problem text={t("offlineNoIsbn")}>
        <NeedsServerHint />
      </Problem>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: t("title"), gestureEnabled: true }} />
      <Toolbar placement="left">
        <Toolbar.Button onPress={closeShare}>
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
    text: { fontSize: 14, lineHeight: 20, color: colors.ink },
  }),
);
