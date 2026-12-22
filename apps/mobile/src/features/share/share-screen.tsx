import { parseSharedBook } from "@hootshelf/core";
import { useMutation } from "@tanstack/react-query";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { getBook } from "../../data/library.ts";
import { bookIdForIsbn, keepToAdd } from "../../data/to-add.ts";
import { localDb } from "../../local-db.ts";
import { fonts } from "../../theme.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import {
  type AddBookFlow,
  type Candidate,
  lookupIsbn,
  rememberLocation,
  resolveBookUrl,
  searchCatalogues,
  useAddBook,
} from "../books/add-book-flow.ts";
import { KnownBook } from "../books/add-question.tsx";
import { reportAdded, reportMessage } from "../books/added.ts";
import { BookCover } from "../books/book-cover.tsx";
import { type Ownership, OwnershipFields } from "../books/ownership.tsx";
import { checkServer } from "../connect/server.ts";
import { toDestination } from "../scan/destination.ts";
import { FoundCard } from "../scan/found-card.tsx";
import { errorCode, Unreachable, useErrorMessage } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { getSession } from "../session/session.ts";
import { announce } from "../shell/announce.tsx";
import {
  Field,
  PrimaryButton,
  RowButton,
  SecondaryButton,
  TextButton,
} from "../shell/form-controls.tsx";
import { readableColumn } from "../shell/layout.ts";
import { useCloseWhileOpen } from "../shell/only-while-open.ts";
import { Problem } from "../shell/problem.tsx";
import { RefusalText } from "../shell/sheet.tsx";
import { Toolbar } from "../shell/toolbar";
import { refresh, useServerReachable } from "../sync/refresh.ts";

const wantToRead: Ownership = {
  kind: "reading-list",
  locationId: null,
  format: null,
  person: null,
};

type OfflineIsbn = {
  isbn13: string;
  bookId: string | null;
};

type Mode =
  | { kind: "resolving" }
  | { kind: "isbn"; isbn13: string }
  | { kind: "search" }
  | { kind: "offline-no-isbn" }
  | { kind: "empty" };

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
 * Handles books shared from outside Hootshelf via `hootshelf://share`.
 * Extracts an ISBN directly when present, otherwise asks the server to inspect
 * a shared URL (such as Thalia or Amazon short links) or falls back to a title
 * search, pre-selecting "Want to read" with all scanner destinations available.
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
  const { t } = useTranslation(["share", "scan", "books", "common"]);
  const reachable = useServerReachable();
  const errorMessage = useErrorMessage();
  const [parsed] = useState(() => parseSharedBook({ url, text, title }));
  const [mode, setMode] = useState<Mode>(() => {
    if (parsed.isbn13) return { kind: "isbn", isbn13: parsed.isbn13 };
    if (parsed.url) return { kind: "resolving" };
    if (parsed.query) return { kind: "search" };
    return { kind: "empty" };
  });
  const [query, setQuery] = useState(parsed.query ?? "");
  const [chosen, setChosen] = useState<Candidate>();
  const [genreId, setGenreId] = useState<string | null>(null);
  const [offline, setOffline] = useState<OfflineIsbn>();

  const close = useCloseWhileOpen(closeShare);
  const flow = useAddBook({
    initial: wantToRead,
    onAdded: (message) => {
      reportAdded(message);
      close();
    },
  });

  const showOfflineIsbn = (isbn13: string) => {
    setOffline({ isbn13, bookId: bookIdForIsbn(localDb, isbn13) });
  };

  const isbnLookup = useMutation({
    mutationFn: async (isbn13: string) => {
      if (!reachable) await checkAgain();
      return lookupIsbn(isbn13);
    },
    onSuccess: (found) => {
      setGenreId(found.genreId);
      flow.prefillFormat(found);
    },
    onError: (error, isbn13) => {
      if (error instanceof Unreachable) {
        announce(t("common:errors.network"));
        isbnLookup.reset();
        showOfflineIsbn(isbn13);
      }
    },
  });

  const titleSearch = useMutation({
    mutationFn: async (title: string) => {
      if (!reachable) await checkAgain();
      return searchCatalogues(title);
    },
    onError: (error) => {
      if (error instanceof Unreachable) {
        titleSearch.reset();
        setMode({ kind: "offline-no-isbn" });
      }
    },
  });

  const urlLookup = useMutation({
    mutationFn: async (link: string) => {
      if (!reachable) await checkAgain();
      return resolveBookUrl(link);
    },
    onSuccess: (resolved) => {
      if (resolved.isbn13) {
        setMode({ kind: "isbn", isbn13: resolved.isbn13 });
        isbnLookup.mutate(resolved.isbn13);
        return;
      }
      const nextQuery = resolved.query ?? parsed.query ?? "";
      setQuery(nextQuery);
      if (nextQuery) {
        setMode({ kind: "search" });
        titleSearch.mutate(nextQuery);
      } else {
        setMode({ kind: "empty" });
      }
    },
    onError: (error) => {
      if (error instanceof Unreachable) {
        setMode({ kind: "offline-no-isbn" });
        return;
      }
      if (parsed.query) {
        setMode({ kind: "search" });
        titleSearch.mutate(parsed.query);
      } else {
        setMode({ kind: "empty" });
      }
    },
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: run once per shared payload
  useEffect(() => {
    refresh();
    if (parsed.isbn13) isbnLookup.mutate(parsed.isbn13);
    else if (parsed.url) urlLookup.mutate(parsed.url);
    else if (parsed.query) titleSearch.mutate(parsed.query);
  }, []);

  const submitSearch = (value = query) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    setChosen(undefined);
    setMode({ kind: "search" });
    titleSearch.mutate(trimmed);
  };

  const openManual = (isbn?: string) => {
    router.replace({
      pathname: "/add-book",
      params: isbn ? { isbn } : {},
    });
  };

  const isbnCode = errorCode(isbnLookup.error);
  const searchCode = errorCode(titleSearch.error);

  let content: ReactNode;
  if (offline) {
    content = (
      <>
        <Text style={styles.text} accessibilityRole="alert">
          {t("common:errors.network")}
        </Text>
        {offline.bookId ? (
          <KnownOffline bookId={offline.bookId} />
        ) : (
          <KeepForLater
            isbn13={offline.isbn13}
            flow={flow}
            onDone={closeShare}
          />
        )}
      </>
    );
  } else if (mode.kind === "resolving") {
    content = <Waiting text={t("checkingLink")} />;
  } else if (mode.kind === "isbn") {
    if (isbnLookup.data) {
      content = (
        <FoundCard
          key={`${isbnLookup.data.isbn13 ?? ""}:${isbnLookup.data.title}:${isbnLookup.data.matches.map((m) => m.book.id).join(",")}`}
          candidate={isbnLookup.data}
          flow={flow}
          genreId={genreId}
          onGenreChange={setGenreId}
          addLabel={t("books:add.submit")}
        >
          {parsed.query && (
            <TextButton
              label={t("searchInstead")}
              onPress={() => {
                isbnLookup.reset();
                submitSearch(parsed.query ?? "");
              }}
            />
          )}
          <TextButton
            label={t("scan:enterByHand")}
            onPress={() => openManual(mode.isbn13)}
          />
        </FoundCard>
      );
    } else if (isbnLookup.isPending) {
      content = <Waiting text={t("books:lookup.searching")} />;
    } else if (isbnCode === "metadata_not_found") {
      content = (
        <Problem text={t("isbnNotFound", { isbn: mode.isbn13 })}>
          {parsed.query && (
            <SecondaryButton
              label={t("searchInstead")}
              onPress={() => {
                isbnLookup.reset();
                submitSearch(parsed.query ?? "");
              }}
            />
          )}
          <SecondaryButton
            label={t("scan:enterByHand")}
            onPress={() => openManual(mode.isbn13)}
          />
        </Problem>
      );
    } else if (isbnCode === "metadata_unavailable") {
      content = (
        <Problem text={t("books:lookup.unavailable")}>
          <SecondaryButton
            label={t("books:lookup.tryAgain")}
            onPress={() => isbnLookup.mutate(mode.isbn13)}
          />
          <SecondaryButton
            label={t("scan:enterByHand")}
            onPress={() => openManual(mode.isbn13)}
          />
        </Problem>
      );
    } else if (isbnLookup.error) {
      content = (
        <Problem text={errorMessage(isbnLookup.error)}>
          <SecondaryButton
            label={t("books:lookup.tryAgain")}
            onPress={() => isbnLookup.mutate(mode.isbn13)}
          />
        </Problem>
      );
    }
  } else if (mode.kind === "search") {
    if (chosen) {
      content = (
        <FoundCard
          key={`${chosen.isbn13 ?? ""}:${chosen.title}:${chosen.matches.map((m) => m.book.id).join(",")}`}
          candidate={chosen}
          flow={flow}
          genreId={genreId}
          onGenreChange={setGenreId}
          addLabel={t("books:add.submit")}
        >
          <TextButton
            label={t("backToResults")}
            onPress={() => {
              flow.reset();
              setChosen(undefined);
            }}
          />
          <TextButton
            label={t("scan:enterByHand")}
            onPress={() => openManual(chosen.isbn13 ?? undefined)}
          />
        </FoundCard>
      );
    } else {
      content = (
        <>
          <View style={styles.searchRow}>
            <View style={styles.searchField}>
              <Field
                label={t("books:lookup.query")}
                value={query}
                onChangeText={setQuery}
                maxLength={200}
                returnKeyType="search"
                autoCorrect={false}
                onSubmitEditing={(event) =>
                  submitSearch(event.nativeEvent.text)
                }
              />
            </View>
            <RowButton
              label={t("books:lookup.search")}
              disabled={titleSearch.isPending}
              onPress={() => submitSearch()}
            />
          </View>
          {titleSearch.isPending && (
            <Waiting text={t("books:lookup.searching")} />
          )}
          {searchCode === "metadata_unavailable" && (
            <Problem text={t("books:lookup.unavailable")}>
              <SecondaryButton
                label={t("books:lookup.tryAgain")}
                onPress={() => submitSearch()}
              />
              <SecondaryButton
                label={t("scan:enterByHand")}
                onPress={() => openManual()}
              />
            </Problem>
          )}
          {titleSearch.error && searchCode !== "metadata_unavailable" && (
            <RefusalText message={errorMessage(titleSearch.error)} />
          )}
          {titleSearch.data?.length === 0 && (
            <Problem text={t("books:lookup.noResults")}>
              <SecondaryButton
                label={t("scan:enterByHand")}
                onPress={() => openManual()}
              />
            </Problem>
          )}
          {titleSearch.data && titleSearch.data.length > 0 && (
            <View style={styles.results}>
              {titleSearch.data.map((candidate, index) => (
                <SearchResultRow
                  // The list is replaced whole for each query, and catalogue
                  // results without an ISBN can match in every other field.
                  // biome-ignore lint/suspicious/noArrayIndexKey: see above
                  key={index}
                  candidate={candidate}
                  onPress={() => {
                    flow.reset();
                    flow.prefillFormat(candidate);
                    setGenreId(candidate.genreId);
                    setChosen(candidate);
                  }}
                />
              ))}
            </View>
          )}
        </>
      );
    }
  } else if (mode.kind === "offline-no-isbn") {
    content = (
      <Problem text={t("offlineNoIsbn")}>
        <NeedsServerHint />
      </Problem>
    );
  } else {
    content = (
      <Problem text={t("nothingUsable")}>
        <SecondaryButton label={t("openAdd")} onPress={() => openManual()} />
      </Problem>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: t("title") }} />
      <Toolbar placement="left">
        <Toolbar.Button onPress={closeShare}>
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

function Waiting({ text }: { text: string }) {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  return (
    <View style={styles.waiting}>
      <ActivityIndicator size="small" color={colors.inkMuted} />
      <Text style={styles.muted}>{text}</Text>
    </View>
  );
}

function SearchResultRow({
  candidate,
  onPress,
}: {
  candidate: Candidate;
  onPress: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("books");
  const facts = [
    candidate.publishedYear,
    candidate.pageCount && t("page.pages", { count: candidate.pageCount }),
  ].filter(Boolean);

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.result, pressed && styles.pressed]}
    >
      <BookCover
        id={candidate.isbn13 ?? candidate.title}
        title={candidate.title}
        authors={candidate.authors}
        thumbnailUrl={null}
        previewUrl={candidate.coverPreviewUrl}
        size="small"
        width={48}
      />
      <View style={styles.resultText}>
        <Text style={styles.resultTitle}>{candidate.title}</Text>
        {candidate.authors.length > 0 && (
          <Text style={styles.resultAuthors}>
            {candidate.authors.join(", ")}
          </Text>
        )}
        {facts.length > 0 && (
          <Text style={styles.resultFacts}>{facts.join(" · ")}</Text>
        )}
      </View>
    </Pressable>
  );
}

function KnownOffline({ bookId }: { bookId: string }) {
  const { t } = useTranslation("books");
  const owned = useLocalData(
    (db) => (getBook(db, bookId)?.copies.length ?? 0) > 0,
  );
  return (
    <KnownBook
      bookId={bookId}
      title={owned ? t("duplicate.title") : undefined}
    />
  );
}

function KeepForLater({
  isbn13,
  flow,
  onDone,
}: {
  isbn13: string;
  flow: AddBookFlow;
  onDone: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["share", "scan", "books"]);
  const keep = () => {
    if (!flow.ready()) return;
    keepToAdd(localDb, {
      isbn13,
      destination: toDestination(flow.ownership),
      scannedAt: Date.now(),
    });
    rememberLocation(flow.ownership.locationId);
    reportMessage(t("scan:offline.kept", { isbn: isbn13 }));
    onDone();
  };

  return (
    <>
      <View style={styles.problem}>
        <Text style={styles.isbn}>
          {t("scan:offline.isbn", { isbn: isbn13 })}
        </Text>
        <Text style={styles.text}>{t("scan:offline.unknown")}</Text>
      </View>
      <OwnershipFields value={flow.ownership} onChange={flow.setOwnership} />
      <RefusalText
        message={flow.personMissing ? t("books:add.choosePerson") : null}
      />
      <PrimaryButton label={t("offlineKeep")} onPress={keep} />
    </>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { ...readableColumn, padding: 20, paddingBottom: 32, gap: 14 },
    text: { fontSize: 14, lineHeight: 20, color: colors.ink },
    muted: {
      flexShrink: 1,
      fontSize: 14,
      lineHeight: 20,
      color: colors.inkMuted,
    },
    waiting: { flexDirection: "row", alignItems: "center", gap: 10 },
    problem: { gap: 6 },
    isbn: {
      fontSize: 16,
      lineHeight: 22,
      fontWeight: "600",
      color: colors.ink,
      fontVariant: ["tabular-nums"],
    },
    searchRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
    searchField: { flex: 1 },
    results: { gap: 10 },
    result: {
      flexDirection: "row",
      gap: 12,
      padding: 12,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.ground,
    },
    pressed: { opacity: 0.6 },
    resultText: { flex: 1, gap: 2 },
    resultTitle: {
      fontFamily: fonts.title,
      fontSize: 16,
      lineHeight: 21,
      color: colors.ink,
    },
    resultAuthors: { fontSize: 14, lineHeight: 19, color: colors.ink },
    resultFacts: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  }),
);
