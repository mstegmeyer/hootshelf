import { isCertainMatch, type Standing, whereItStands } from "@hootshelf/core";
import { router } from "expo-router";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import {
  catalogueAsk,
  findBooks,
  keepsIsbn,
  offered,
  whereOf,
} from "../../data/find.ts";
import { getBook, listLibrary } from "../../data/library.ts";
import { readOnce } from "../../data/read-once.ts";
import { listCurrent } from "../../data/reading.ts";
import type { LocalDb } from "../../data/schema.ts";
import { bookIdForIsbn, listToAdd } from "../../data/to-add.ts";
import { useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import {
  addedCount,
  madeSince,
  subscribeAdding,
  withMade,
} from "../add/adding.ts";
import { openAddCard } from "../add/open-add-card.ts";
import { useStandingWords } from "../add/standing-words.ts";
import { type Candidate, useAddBook } from "../books/add-book-flow.ts";
import { BookCover } from "../books/book-cover.tsx";
import { heldBook } from "../books/removal.ts";
import { setLibraryText } from "../library/library-query.ts";
import { KeepForLater, KnownOffline } from "../scan/offline-isbn.tsx";
import { errorCode, useErrorMessage } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { useSession } from "../session/session.ts";
import { useAnnounce } from "../shell/announce.tsx";
import { openLibrary } from "../shell/chosen-book.ts";
import { RowButton, TextButton } from "../shell/form-controls.tsx";
import { largeTextScale } from "../shell/layout.ts";
import { useHeld } from "../sync/held.ts";
import { useServerReachable } from "../sync/refresh.ts";
import { LibraryLines } from "../transcripts/library-lines.tsx";
import { BookHit, hitStyles, Marked } from "./book-hit.tsx";
import { useCatalogues } from "./use-catalogues.ts";

const shown = 5;
const saidAfterMs = 1000;

const readLibrary = readOnce(listLibrary);

/** The ids and ISBNs of the books that are in the library. */
const inLibrary = (db: LocalDb, userId: string) =>
  new Set(
    readLibrary(db, userId).items.flatMap((item) => [item.id, ...item.isbns]),
  );

export function FindResults({ q, own }: { q: string; own?: string }) {
  const styles = useThemed(hitStyles);
  const { t } = useTranslation(["find", "library", "books"]);
  const errorMessage = useErrorMessage();
  const reachable = useServerReachable();
  const userId = useSession().user?.id ?? "";
  const { has } = useHeld();
  const { mine, total, close } = useLocalData((db) =>
    findBooks(db, userId, q, (id) => has(heldBook(id))),
  );
  const reads = useLocalData((db) => listCurrent(db, userId));
  const catalogues = useCatalogues(q);
  // What is added while this search stands stays in its place.
  const added = useSyncExternalStore(subscribeAdding, addedCount);
  const [search, setSearch] = useState({ q, since: added });
  if (search.q !== q) setSearch({ q, since: added });
  const toAdd = useLocalData((db) => {
    if (!catalogues.candidates) return [];
    const known = inLibrary(db, userId);
    for (const id of madeSince(search.since)) {
      known.delete(id);
      for (const isbn of getBook(db, id, userId)?.isbns ?? []) {
        known.delete(isbn);
      }
    }
    return offered(
      catalogues.candidates.map((found) => withMade(db, userId, found)),
      known,
    );
  });
  const keeping = keepsIsbn(catalogueAsk(q), reachable, total);
  const nothing =
    !keeping &&
    catalogues.settled &&
    !catalogues.error &&
    total + close.length + toAdd.length === 0;

  useSaid(
    q,
    catalogues.settled
      ? [
          t("mine", { count: total }),
          toAdd.length > 0 && t("toAdd", { count: toAdd.length }),
        ]
          .filter(Boolean)
          .join(", ")
      : null,
  );

  return (
    <>
      {total > 0 && (
        <View style={styles.section}>
          <Text style={styles.heading} accessibilityRole="header">
            {t("yours")}
          </Text>
          {mine.slice(0, shown).map((item) => (
            <BookHit key={item.id} item={item} where={item.where} q={q} />
          ))}
          {total > shown && (
            <View style={styles.actions}>
              <TextButton
                label={t("all", { count: total })}
                onPress={() => {
                  setLibraryText(q);
                  openLibrary();
                }}
              />
            </View>
          )}
        </View>
      )}
      {close.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.heading} accessibilityRole="header">
            {t("library:didYouMean")}
          </Text>
          {close.map((item) => (
            <BookHit
              key={item.id}
              item={item}
              where={whereOf(
                item,
                reads.items.find((read) => read.book.id === item.id),
              )}
            />
          ))}
        </View>
      )}
      {!reachable && (
        <View style={styles.section}>
          <Text style={styles.note}>{t("offline")}</Text>
          {keeping && <KeepIsbn key={keeping} isbn13={keeping} />}
        </View>
      )}
      {(catalogues.looking || catalogues.error || toAdd.length > 0) && (
        <View style={styles.section}>
          <Text style={styles.heading} accessibilityRole="header">
            {t("addHeading")}
          </Text>
          {catalogues.looking && (
            <Text style={styles.note}>{t("searching")}</Text>
          )}
          {catalogues.error && (
            <View style={styles.actions}>
              <Text style={styles.note}>
                {errorCode(catalogues.error) === "metadata_unavailable"
                  ? t("books:lookup.unavailable")
                  : errorMessage(catalogues.error)}
              </Text>
              <RowButton
                label={t("books:lookup.tryAgain")}
                onPress={catalogues.retry}
              />
            </View>
          )}
          {toAdd.map((candidate, index) => (
            <Offer
              own={own}
              // Replaced as a whole, never reordered.
              // biome-ignore lint/suspicious/noArrayIndexKey: see above
              key={index}
              candidate={candidate}
              q={q}
            />
          ))}
        </View>
      )}
      {nothing && <Nothing q={q} own={own} />}
      {/* Last, because they come late and would push what is above them. */}
      <LibraryLines q={q} />
    </>
  );
}

/** Says how many were found, once typing rests. */
function useSaid(q: string, counts: string | null) {
  const [said, setSaid] = useState("");
  // biome-ignore lint/correctness/useExhaustiveDependencies: other words with the same counts are said again
  useEffect(() => {
    setSaid("");
    if (counts === null) return;
    const timer = setTimeout(() => setSaid(counts), saidAfterMs);
    return () => clearTimeout(timer);
  }, [q, counts]);
  useAnnounce(said);
}

/** A catalogue's book that is not in the library. */
function Offer({
  candidate,
  q,
  own,
}: {
  candidate: Candidate;
  q: string;
  own?: string;
}) {
  const styles = useThemed(hitStyles);
  const { t } = useTranslation("find");
  const isLarge = useWindowDimensions().fontScale > largeTextScale;
  const standing = whereItStands(
    candidate.matches.filter((match) => isCertainMatch(candidate.title, match)),
  );
  const add = (
    <RowButton
      label={t("add")}
      accessibilityLabel={t("addBook", { title: candidate.title })}
      onPress={() => openAddCard({ candidate, own })}
    />
  );
  return (
    <View style={styles.row}>
      <BookCover
        id={candidate.isbn13 ?? candidate.title}
        title={candidate.title}
        authors={candidate.authors}
        thumbnailUrl={null}
        previewUrl={candidate.coverPreviewUrl}
        size="spine"
        width={44}
      />
      <View style={styles.text}>
        <Marked style={styles.title} text={candidate.title} q={q} />
        <Marked
          style={styles.detail}
          text={[candidate.authors.join(", "), candidate.publishedYear]
            .filter(Boolean)
            .join(", ")}
          q={q}
          lines={2}
        />
        {standing && <WhereItStands standing={standing} />}
        {isLarge && <View style={styles.actions}>{add}</View>}
      </View>
      {!isLarge && add}
    </View>
  );
}

function WhereItStands({ standing }: { standing: Standing }) {
  const styles = useThemed(hitStyles);
  const words = useStandingWords();
  return <Text style={styles.detail}>{words(standing)}</Text>;
}

/** An ISBN typed while the server is away can be looked up later. */
function KeepIsbn({ isbn13 }: { isbn13: string }) {
  const styles = useThemed(hitStyles);
  const { t } = useTranslation("find");
  const flow = useAddBook({ onAdded: () => {} });
  const kept = useLocalData((db) =>
    listToAdd(db).some((entry) => entry.isbn13 === isbn13),
  );
  const own = useLocalData((db) => bookIdForIsbn(db, isbn13));
  if (kept) return <Text style={styles.note}>{t("listed")}</Text>;
  if (own) return <KnownOffline bookId={own} />;
  return (
    <KeepForLater
      isbn13={isbn13}
      flow={flow}
      keepLabel={t("keep")}
      onDone={() => {}}
    />
  );
}

function Nothing({ q, own }: { q: string; own?: string }) {
  const styles = useThemed(hitStyles);
  const { t } = useTranslation("find");
  const reachable = useServerReachable();
  const asked = catalogueAsk(q);
  return (
    <View style={[styles.section, spaced.nothing]}>
      <Text style={styles.heading} accessibilityRole="header">
        {t("nothing", { q })}
      </Text>
      <Text style={styles.note}>{t("nothingHint")}</Text>
      <View style={styles.actions}>
        <RowButton
          label={t("enterByHand")}
          disabled={!reachable}
          onPress={() =>
            router.navigate({
              pathname: "/add-book",
              params:
                asked?.kind === "isbn"
                  ? { isbn: asked.value, own }
                  : { tab: "manual", title: q, own },
            })
          }
        />
        {!reachable && <NeedsServerHint />}
      </View>
    </View>
  );
}

const spaced = StyleSheet.create({ nothing: { paddingTop: 8 } });
