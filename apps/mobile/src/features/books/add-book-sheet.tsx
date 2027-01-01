import {
  extraIsbns,
  hasReadingUnchanged,
  isbnMatchOf,
  isInLibrary,
  matchesToChoose,
  parseBookQuery,
  replacesExistingFile,
} from "@hootshelf/core";
import { useMutation } from "@tanstack/react-query";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { listGenres } from "../../data/genres.ts";
import { getToAdd, removeToAdd } from "../../data/to-add.ts";
import { useFormat } from "../../format.ts";
import { localDb } from "../../local-db.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useGenreName } from "../genres/genre-name.ts";
import { GenreRow } from "../genres/genre-row.tsx";
import { toOwnership } from "../scan/destination.ts";
import { errorCode, useErrorMessage } from "../server/call.ts";
import { Chevron } from "../shell/chevron.tsx";
import { openBook, rootPath } from "../shell/chosen-book.ts";
import {
  Field,
  PrimaryButton,
  RowButton,
  SecondaryButton,
  TextButton,
} from "../shell/form-controls.tsx";
import { readableColumn } from "../shell/layout.ts";
import { ModalScroll } from "../shell/modal-scroll.tsx";
import { useCloseWhileOpen } from "../shell/only-while-open.ts";
import { Problem } from "../shell/problem.tsx";
import { SegmentedControl } from "../shell/segmented-control.tsx";
import { RefusalText } from "../shell/sheet.tsx";
import { Toolbar } from "../shell/toolbar";
import {
  type AddBookFlow,
  type BookMatch,
  type BookPayload,
  type Candidate,
  fromCandidate,
  lookupIsbn,
  type Staged,
  searchCatalogues,
  useAddBook,
  useBookErrorMessage,
} from "./add-book-flow.ts";
import { EbookUpload } from "./add-book-upload.tsx";
import { MatchesChoice } from "./add-question.tsx";
import { reportAdded } from "./added.ts";
import { BookCover } from "./book-cover.tsx";
import { BookFormFields, useBookForm } from "./book-form.tsx";
import { CandidateCard, type CardCover } from "./candidate.tsx";
import { type PickedCover, useCoverChoice } from "./cover-choice.ts";
import { FormatRow, type Ownership, OwnershipFields } from "./ownership.tsx";

type Tab = "search" | "manual" | "upload";
type Intent = "add" | "next";

const borrowed: Ownership = {
  kind: "borrowed",
  locationId: null,
  format: null,
  person: null,
};

/**
 * "Add a book" by a search, by hand or from an e-book file, as the web's Add
 * dialog without the cover image. `tab` "upload" opens on the file and
 * "manual" on manual entry; `isbn` opens manual entry with it; `lookupIsbn`
 * looks it up and `title` searches for it; `entry` is a book of the "To add"
 * list, whose choice of where it goes is filled in and which leaves the list
 * once added; `own` is "borrowed" to start with a book someone lent us;
 * `locationId` is the place to start with instead of the last one used.
 */
export function AddBookSheet() {
  const styles = useThemed(themedStyles);
  const params = useLocalSearchParams<{
    tab?: "manual" | "upload";
    isbn?: string;
    lookupIsbn?: string;
    title?: string;
    entry?: string;
    own?: string;
    locationId?: string;
  }>();
  const { t } = useTranslation(["books", "common"]);
  const format = useFormat();
  const bookErrorMessage = useBookErrorMessage();
  const [entry] = useState(() =>
    params.entry ? getToAdd(localDb, Number(params.entry)) : null,
  );
  const isbn = entry?.isbn13 ?? params.isbn;
  const [tab, setTab] = useState<Tab>(
    isbn ? "manual" : (params.tab ?? "search"),
  );
  const [initialQuery, setInitialQuery] = useState(
    params.lookupIsbn ?? params.title,
  );
  const [searchKey, setSearchKey] = useState(0);
  /** The search result to confirm, which takes the place of the segments. */
  const [chosen, setChosen] = useState<Candidate>();
  /** Manual entry holds a result that was "Not the right book?". */
  const rejected = useRef(false);
  const [manual, setManual] = useState<{
    key: number;
    values: Partial<BookPayload>;
  }>(() => ({
    key: 0,
    values: isbn
      ? { isbns: [isbn] }
      : params.tab === "manual"
        ? { title: params.title }
        : {},
  }));
  /** An e-book file the book is added with, instead of an ownership. */
  const [ebook, setEbook] = useState<Staged>();
  const [intent, setIntent] = useState<Intent>("add");
  const [added, setAdded] = useState<string>();
  const unlisted = useRef(false);
  const coverChoice = useCoverChoice();
  /** The match chosen for a candidate, which its card's cover depends on. */
  const [selection, setSelection] = useState<{
    candidate: Candidate;
    id: string | null;
  }>();
  const selectedIdFor = (candidate: Candidate) =>
    selection?.candidate === candidate
      ? selection.id
      : (matchesToChoose(candidate.matches)[0]?.book.id ?? null);

  const startNext = () => {
    flow.reset();
    setEbook(undefined);
    setInitialQuery(undefined);
    setChosen(undefined);
    setTab("search");
    setSearchKey((key) => key + 1);
  };

  const close = useCloseWhileOpen();
  const flow = useAddBook({
    initial: entry
      ? toOwnership(entry.destination)
      : params.own === "borrowed"
        ? borrowed
        : params.locationId
          ? toOwnership({
              kind: "library",
              locationId: params.locationId,
              format: null,
            })
          : undefined,
    ebook,
    onAdded: ({ message }) => {
      reportAdded(message);
      setEbook(undefined);
      if (entry && !unlisted.current) {
        unlisted.current = true;
        removeToAdd(localDb, entry.seq);
      }
      if (intent === "add") {
        close();
        return;
      }
      setAdded(message);
      startNext();
    },
  });
  const skip = () => (intent === "add" ? router.back() : startNext());

  const createBook = (
    payload: BookPayload,
    next: Intent,
    cover?: PickedCover,
  ) => {
    setIntent(next);
    setAdded(undefined);
    flow.create(payload, cover);
  };
  // No pencil for a copy of a book the library has.
  const cardCover = (candidate: Candidate): CardCover =>
    selectedIdFor(candidate) !== null
      ? {}
      : {
          picked: coverChoice.pickedFor(candidate),
          onChooseCover: () => coverChoice.choose(candidate, ebook?.coverUrl),
        };
  const addToMatch = (
    match: BookMatch,
    isbn13: string | null,
    next: Intent,
  ) => {
    setIntent(next);
    setAdded(undefined);
    flow.addToMatch(match, isbn13);
  };

  const manualFooter = (payload: () => BookPayload, complete = true) => (
    <View style={styles.footer}>
      <OwnershipOrFile
        ebook={ebook}
        onRemoveFile={() => setEbook(undefined)}
        flow={flow}
        format={format}
        bookErrorMessage={bookErrorMessage}
      />
      <PrimaryButton
        label={t("add.submitNext")}
        busy={flow.isPending && intent === "next"}
        disabled={!complete || flow.isPending}
        onPress={() => createBook(payload(), "next")}
      />
      <SecondaryButton
        label={t("add.submit")}
        busy={flow.isPending && intent === "add"}
        disabled={!complete || flow.isPending}
        onPress={() => createBook(payload(), "add")}
      />
    </View>
  );

  const renderCandidateActions = (
    candidate: Candidate,
    toPayload: (candidate: Candidate) => BookPayload,
  ) => (
    <CandidateActions
      key={`${candidate.isbn13 ?? ""}:${candidate.title}:${candidate.matches.map((m) => m.book.id).join(",")}`}
      candidate={candidate}
      payload={toPayload(candidate)}
      ebook={ebook}
      onRemoveFile={() => setEbook(undefined)}
      flow={flow}
      intent={intent}
      selectedId={selectedIdFor(candidate)}
      onSelect={(id) => setSelection({ candidate, id })}
      onCreate={(payload, next) =>
        createBook(payload, next, cardCover(candidate).picked)
      }
      onAddToMatch={addToMatch}
      onSkip={skip}
    />
  );

  const fillManual = (values: Partial<BookPayload>) => {
    rejected.current = false;
    setManual((m) => ({ key: m.key + 1, values }));
  };
  const openManual = (values: Partial<BookPayload>) => {
    fillManual(values);
    setTab("manual");
  };
  /** The EPUB's own cover is used when the book is added without a URL. */
  const fromEbook = (candidate: Candidate): BookPayload => ({
    ...fromCandidate(candidate),
    coverUrl: ebook?.coverUrl ? undefined : (candidate.coverUrl ?? undefined),
  });
  return (
    <>
      <Stack.Screen options={{ title: t("add.title") }} />
      <Toolbar placement="left">
        <Toolbar.Button onPress={() => router.back()}>
          {t("common:form.cancel")}
        </Toolbar.Button>
      </Toolbar>
      <ModalScroll contentContainerStyle={styles.content}>
        {!chosen && (
          <SegmentedControl
            label={t("add.title")}
            value={tab}
            options={[
              { value: "search", label: t("add.tabs.search") },
              { value: "manual", label: t("add.tabs.manualShort") },
              { value: "upload", label: t("add.tabs.uploadShort") },
            ]}
            onChange={(next) => {
              setInitialQuery(undefined);
              setTab(next);
            }}
          />
        )}
        {added && <Text style={styles.added}>{added}</Text>}
        {tab === "search" && (
          <BookSearch
            key={searchKey}
            initialQuery={searchKey === 0 ? initialQuery : undefined}
            chosen={chosen}
            cover={cardCover}
            onChoose={(candidate) => {
              flow.reset();
              flow.prefillFormat(candidate);
              setChosen(candidate);
            }}
            onNotRight={(candidate) => {
              setChosen(undefined);
              fillManual(fromCandidate(candidate));
              rejected.current = true;
            }}
            onNewSearch={() => {
              if (rejected.current) fillManual({});
            }}
            onManual={(entered) => {
              // What was "not the right book" is there to be corrected.
              if (rejected.current) return setTab("manual");
              flow.prefillFormat(null);
              openManual(entered ? { isbns: [entered] } : {});
            }}
          >
            {(candidate) => renderCandidateActions(candidate, fromCandidate)}
          </BookSearch>
        )}
        {tab === "manual" && (
          <ManualEntry key={manual.key} values={manual.values}>
            {(payload, complete) => manualFooter(payload, complete)}
          </ManualEntry>
        )}
        {tab === "upload" && (
          <EbookUpload
            staged={ebook}
            cover={cardCover}
            onStaged={(staged) => {
              flow.reset();
              setEbook(staged);
            }}
            onNotRight={(candidate) => openManual(fromEbook(candidate))}
            onOpenBook={(bookId) => {
              router.dismissAll();
              openBook(rootPath.library, bookId);
            }}
          >
            {(candidate) => renderCandidateActions(candidate, fromEbook)}
          </EbookUpload>
        )}
      </ModalScroll>
    </>
  );
}

function CandidateActions({
  candidate,
  payload,
  ebook,
  onRemoveFile,
  flow,
  intent,
  selectedId,
  onSelect,
  onCreate,
  onAddToMatch,
  onSkip,
}: {
  candidate: Candidate;
  payload: BookPayload;
  ebook: Staged | undefined;
  onRemoveFile: () => void;
  flow: AddBookFlow;
  intent: Intent;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onCreate: (payload: BookPayload, intent: Intent) => void;
  onAddToMatch: (
    match: BookMatch,
    isbn13: string | null,
    intent: Intent,
  ) => void;
  onSkip: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("books");
  const format = useFormat();
  const bookErrorMessage = useBookErrorMessage();
  const choices = matchesToChoose(candidate.matches);
  const [genreId, setGenreId] = useState(candidate.genreId);
  const selectedMatch =
    choices.find((match) => match.book.id === selectedId) ?? null;
  const isExactIsbn = isbnMatchOf(candidate.matches) !== null;
  const replacesFile =
    selectedMatch !== null &&
    ebook !== undefined &&
    replacesExistingFile(selectedMatch, ebook);
  const readingKept = hasReadingUnchanged(selectedMatch, flow.ownership, ebook);
  const nothingToAdd =
    selectedMatch !== null &&
    readingKept &&
    extraIsbns(selectedMatch, candidate.isbn13) === null;

  const submitLabel = !selectedMatch
    ? t("add.submit")
    : replacesFile
      ? t("upload.replace")
      : isExactIsbn
        ? !ebook &&
          flow.ownership.kind === "library" &&
          selectedMatch.copies.length > 0
          ? t("duplicate.addCopy")
          : t("duplicate.addToBook")
        : t("same.attach");

  return (
    <View style={styles.footer}>
      {candidate.matches.length > 0 && (
        <MatchesChoice
          matches={candidate.matches}
          selectedId={selectedId}
          onSelect={onSelect}
          hasIsbn={candidate.isbn13 !== null}
        />
      )}
      {replacesFile && ebook && (
        <View style={styles.notice}>
          <Text style={styles.noticeTitle}>
            {t("upload.replaceTitle", { format: ebook.format.toUpperCase() })}
          </Text>
          <Text style={styles.noticeText}>{t("upload.replaceText")}</Text>
        </View>
      )}
      <OwnershipOrFile
        ebook={ebook}
        onRemoveFile={onRemoveFile}
        flow={flow}
        format={format}
        bookErrorMessage={bookErrorMessage}
        withFormat={selectedMatch !== null}
      />
      {!selectedMatch && (
        <Details
          genreId={genreId}
          onGenreChange={setGenreId}
          ownership={ebook ? undefined : flow.ownership}
          onOwnershipChange={flow.setOwnership}
        />
      )}
      {readingKept && (
        <Text style={styles.muted}>{t("duplicate.readingUnchanged")}</Text>
      )}
      {selectedMatch ? (
        <>
          <PrimaryButton
            label={submitLabel}
            busy={flow.isPending}
            disabled={flow.isPending || nothingToAdd}
            onPress={() => onAddToMatch(selectedMatch, candidate.isbn13, "add")}
          />
          <SecondaryButton
            label={t("duplicate.skip")}
            disabled={flow.isPending}
            onPress={onSkip}
          />
        </>
      ) : (
        <>
          <PrimaryButton
            label={t("add.submitNext")}
            busy={flow.isPending && intent === "next"}
            disabled={flow.isPending}
            onPress={() => onCreate({ ...payload, genreId }, "next")}
          />
          <SecondaryButton
            label={t("add.submit")}
            busy={flow.isPending && intent === "add"}
            disabled={flow.isPending}
            onPress={() => onCreate({ ...payload, genreId }, "add")}
          />
        </>
      )}
    </View>
  );
}

/** What can be left as it is, folded away under a line saying what is set. */
function Details({
  genreId,
  onGenreChange,
  ownership,
  onOwnershipChange,
}: {
  genreId: string | null;
  onGenreChange: (genreId: string | null) => void;
  /** Where the book goes; not given when it comes with a file. */
  ownership: Ownership | undefined;
  onOwnershipChange: (ownership: Ownership) => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("books");
  const genreName = useGenreName();
  const genre = useLocalData(listGenres).find((g) => g.id === genreId);
  const [open, setOpen] = useState(false);
  const copy = ownership?.kind === "library" ? ownership : undefined;
  const summary = [
    genre && genreName(genre),
    copy?.format && t(`copies.formats.${copy.format}`),
  ].filter(Boolean);

  return (
    <View style={[styles.details, open && styles.detailsOpen]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={({ pressed }) => [
          styles.detailsHeading,
          pressed && styles.pressed,
        ]}
      >
        <Text style={styles.detailsTitle}>{t("add.detailsWithoutSeries")}</Text>
        <Text style={styles.detailsSummary} numberOfLines={1}>
          {summary.length > 0 ? summary.join(" · ") : t("add.noneSet")}
        </Text>
        <Chevron direction={open ? "down" : "right"} />
      </Pressable>
      {open && (
        <>
          <GenreRow value={genreId} onChange={onGenreChange} />
          {copy && (
            <FormatRow
              value={copy.format}
              onChange={(format) => onOwnershipChange({ ...copy, format })}
            />
          )}
        </>
      )}
    </View>
  );
}

function OwnershipOrFile({
  ebook,
  onRemoveFile,
  flow,
  format,
  bookErrorMessage,
  withFormat = true,
}: {
  withFormat?: boolean;
  ebook: Staged | undefined;
  onRemoveFile: () => void;
  flow: AddBookFlow;
  format: ReturnType<typeof useFormat>;
  bookErrorMessage: (error: Error) => string;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("books");
  return (
    <>
      {ebook ? (
        <View style={styles.withFile}>
          <Text style={styles.text}>
            {t("upload.withFile", {
              name: ebook.name,
              size: format.fileSize(ebook.size),
            })}
          </Text>
          <TextButton label={t("upload.removeFile")} onPress={onRemoveFile} />
        </View>
      ) : (
        <OwnershipFields
          value={flow.ownership}
          onChange={flow.setOwnership}
          withFormat={withFormat}
        />
      )}
      <RefusalText
        message={flow.personMissing ? t("add.choosePerson") : null}
      />
      <RefusalText message={flow.error ? bookErrorMessage(flow.error) : null} />
    </>
  );
}

function ManualEntry({
  values,
  children,
}: {
  values: Partial<BookPayload>;
  children: (payload: () => BookPayload, complete: boolean) => ReactNode;
}) {
  const form = useBookForm(values);
  return (
    <>
      <BookFormFields form={form} />
      {children(
        () => ({
          ...form.payload(),
          coverUrl: values.coverUrl,
          sources: values.sources,
        }),
        form.complete,
      )}
    </>
  );
}

type SearchProps = {
  /** Fills the field with this and looks it up or searches for it. */
  initialQuery?: string;
  /** The book to confirm; the results show while there is none. */
  chosen: Candidate | undefined;
  /** A book was found or picked. */
  onChoose: (candidate: Candidate) => void;
  /** "Not the right book?": back to the results. */
  onNotRight: (candidate: Candidate) => void;
  /** The chosen book's cover on its card. */
  cover: (candidate: Candidate) => CardCover;
  /** Something else is being looked for. */
  onNewSearch: () => void;
  /** Manual entry, with the ISBN when there is one. */
  onManual: (isbn?: string) => void;
  /** Where it goes and the add buttons for the chosen book. */
  children: (candidate: Candidate) => ReactNode;
};

/** Runs `run` once when the search opens with a value, as if it was entered. */
function useInitialRun(
  value: string | undefined,
  run: (value: string) => void,
) {
  const ran = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only on mount
  useEffect(() => {
    if (ran.current || !value?.trim()) return;
    ran.current = true;
    run(value);
  }, []);
}

/**
 * One field for both ways of finding a book: an ISBN is looked up, anything
 * else is searched for by title or author.
 */
function BookSearch({
  initialQuery,
  chosen,
  onChoose,
  onNotRight,
  cover,
  onNewSearch,
  onManual,
  children,
}: SearchProps) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("books");
  const errorMessage = useErrorMessage();
  const [query, setQuery] = useState(initialQuery ?? "");
  const lookup = useMutation({ mutationFn: lookupIsbn, onSuccess: onChoose });
  const search = useMutation({ mutationFn: searchCatalogues });
  /** The ISBN that was looked up last, if it was one. */
  const isbn = lookup.variables;
  // The field's own text: the last keystrokes may not be in the state yet.
  const run = (value: string) => {
    const asked = parseBookQuery(value);
    if (!asked) return;
    lookup.reset();
    search.reset();
    onNewSearch();
    if (asked.kind === "isbn") lookup.mutate(asked.isbn13);
    else search.mutate(asked.text);
  };
  useInitialRun(initialQuery, run);

  if (chosen) {
    return (
      <View style={styles.tab}>
        <CandidateCard
          candidate={chosen}
          onNotRight={() => onNotRight(chosen)}
          {...cover(chosen)}
        />
        {children(chosen)}
      </View>
    );
  }

  const error = lookup.error ?? search.error;
  const code = errorCode(error);
  const results = lookup.data ? [lookup.data] : search.data;
  const manual = (
    <SecondaryButton
      label={t("lookup.enterManually")}
      onPress={() => onManual(isbn)}
    />
  );

  return (
    <View style={styles.tab}>
      <View style={styles.searchRow}>
        <View style={styles.searchField}>
          <Field
            label={t("add.field")}
            value={query}
            onChangeText={setQuery}
            maxLength={200}
            returnKeyType="search"
            autoFocus={query === ""}
            autoCorrect={false}
            onSubmitEditing={(event) => run(event.nativeEvent.text)}
          />
        </View>
        <RowButton
          label={t("lookup.search")}
          disabled={lookup.isPending || search.isPending}
          onPress={() => run(query)}
        />
      </View>
      {(lookup.isPending || search.isPending) && (
        <Text style={styles.muted}>{t("lookup.searching")}</Text>
      )}
      {code === "metadata_not_found" && (
        <Problem text={t("lookup.notFound")}>{manual}</Problem>
      )}
      {code === "metadata_unavailable" && (
        <Problem text={t("lookup.unavailable")}>
          <SecondaryButton
            label={t("lookup.tryAgain")}
            onPress={() => run(query)}
          />
          {manual}
        </Problem>
      )}
      {error &&
        code !== "metadata_not_found" &&
        code !== "metadata_unavailable" && (
          <RefusalText message={errorMessage(error)} />
        )}
      {results?.length === 0 && (
        <Problem text={t("lookup.noResults")}>{manual}</Problem>
      )}
      {results && results.length > 0 && (
        <>
          <View accessibilityLabel={t("lookup.results")}>
            {results.map((candidate, index) => (
              <Result
                // A result list is replaced as a whole, never reordered, and
                // results without an ISBN have nothing else unique.
                // biome-ignore lint/suspicious/noArrayIndexKey: see above
                key={index}
                candidate={candidate}
                onPress={() => onChoose(candidate)}
              />
            ))}
          </View>
          <View style={styles.notInList}>
            <Text style={styles.muted}>{t("lookup.notInList")}</Text>
            <TextButton
              label={t("lookup.enterByHand")}
              onPress={() => onManual(isbn)}
            />
          </View>
        </>
      )}
    </View>
  );
}

/** A search result, told apart from others by what its edition states. */
function Result({
  candidate,
  onPress,
}: {
  candidate: Candidate;
  onPress: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("books");
  const format = useFormat();
  const edition = [
    candidate.publisher,
    candidate.format && t(`copies.formats.${candidate.format}`),
    candidate.language && format.language(candidate.language),
  ].filter(Boolean);

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.result, pressed && styles.resultPressed]}
    >
      <BookCover
        id={candidate.isbn13 ?? candidate.title}
        title={candidate.title}
        authors={candidate.authors}
        thumbnailUrl={null}
        previewUrl={candidate.coverPreviewUrl}
        size="spine"
        width={40}
      />
      <View style={styles.resultText}>
        <Text style={styles.resultTitle} numberOfLines={2}>
          {candidate.title}
        </Text>
        <Text style={styles.resultAuthor} numberOfLines={1}>
          {[candidate.authors.join(", "), candidate.publishedYear]
            .filter(Boolean)
            .join(" · ")}
        </Text>
        {edition.length > 0 && (
          <Text style={styles.resultDetail}>{edition.join(" · ")}</Text>
        )}
        {isInLibrary(candidate) && (
          <Text style={styles.inLibrary}>{t("add.inYourLibrary")}</Text>
        )}
      </View>
    </Pressable>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { ...readableColumn, padding: 20, gap: 20 },
    tab: { gap: 20 },
    footer: { gap: 12 },
    withFile: { gap: 4, alignItems: "flex-start" },
    searchRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
    searchField: { flex: 1 },
    text: { fontSize: 14, lineHeight: 20, color: colors.ink },
    details: {
      gap: 12,
      borderTopWidth: 1,
      borderBottomWidth: 1,
      borderColor: colors.border,
      paddingBottom: 1,
    },
    detailsOpen: { paddingBottom: 12 },
    detailsHeading: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      minHeight: 48,
      // The turned chevron reaches past its box, and so past the rows' edge.
      paddingRight: 3,
    },
    pressed: { opacity: 0.5 },
    detailsTitle: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
    detailsSummary: {
      flex: 1,
      textAlign: "right",
      fontSize: 14,
      lineHeight: 20,
      color: colors.inkMuted,
    },
    muted: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    added: { fontSize: 14, lineHeight: 20, color: colors.accent },
    notice: {
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderRadius: 12,
      backgroundColor: colors.raised,
      gap: 4,
    },
    noticeTitle: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
    noticeText: { fontSize: 14, lineHeight: 20, color: colors.inkNav },
    result: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 84,
      paddingVertical: 10,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    resultPressed: { backgroundColor: colors.raised },
    resultText: { flex: 1 },
    resultTitle: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
    resultAuthor: { fontSize: 14, lineHeight: 20, color: colors.ink },
    resultDetail: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
    inLibrary: {
      alignSelf: "flex-start",
      marginTop: 2,
      paddingHorizontal: 10,
      paddingVertical: 2,
      borderRadius: 999,
      overflow: "hidden",
      backgroundColor: colors.raised,
      fontSize: 12,
      fontWeight: "500",
      color: colors.accent,
    },
    notInList: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      columnGap: 6,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
  }),
);
