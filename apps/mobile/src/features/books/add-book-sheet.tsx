import {
  extraIsbns,
  hasReadingUnchanged,
  isbnMatchOf,
  matchesToChoose,
  replacesExistingFile,
} from "@hootshelf/core";
import { useMutation } from "@tanstack/react-query";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { getToAdd, removeToAdd } from "../../data/to-add.ts";
import { useFormat } from "../../format.ts";
import { localDb } from "../../local-db.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { GenreRow } from "../genres/genre-row.tsx";
import { toOwnership } from "../scan/destination.ts";
import { errorCode, useErrorMessage } from "../server/call.ts";
import { openBook } from "../shell/chosen-book.ts";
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
import { CandidateCard } from "./candidate.tsx";
import { type Ownership, OwnershipFields } from "./ownership.tsx";

type Tab = "isbn" | "search" | "manual" | "upload";
type Intent = "add" | "next";

const borrowed: Ownership = {
  kind: "borrowed",
  locationId: null,
  format: null,
  person: null,
};

/**
 * "Add a book" by ISBN, by a title search, by hand or from an e-book file,
 * as the web's Add dialog without the cover image. `isbn` opens manual entry
 * with it; `lookupIsbn` opens the ISBN lookup and looks it up; `title` opens
 * the title search and searches for it; `entry` is a book of the "To add"
 * list, whose choice of where it goes is filled in and which leaves the list
 * once added; `own` is "borrowed" to start with a book someone lent us;
 * `locationId` is the place to start with instead of the last one used.
 */
export function AddBookSheet() {
  const styles = useThemed(themedStyles);
  const params = useLocalSearchParams<{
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
    isbn ? "manual" : params.title && !params.lookupIsbn ? "search" : "isbn",
  );
  const [initialIsbn, setInitialIsbn] = useState(params.lookupIsbn);
  const [initialTitle, setInitialTitle] = useState(params.title);
  const [isbnKey, setIsbnKey] = useState(0);
  const [manual, setManual] = useState<{
    key: number;
    values: Partial<BookPayload>;
  }>(() => ({ key: 0, values: isbn ? { isbns: [isbn] } : {} }));
  /** An e-book file the book is added with, instead of an ownership. */
  const [ebook, setEbook] = useState<Staged>();
  const [intent, setIntent] = useState<Intent>("add");
  const [added, setAdded] = useState<string>();
  const unlisted = useRef(false);

  const startNext = () => {
    flow.reset();
    setEbook(undefined);
    setInitialIsbn(undefined);
    setInitialTitle(undefined);
    setTab("isbn");
    setIsbnKey((key) => key + 1);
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
    onAdded: (message) => {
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

  const createBook = (payload: BookPayload, next: Intent) => {
    setIntent(next);
    setAdded(undefined);
    flow.create(payload);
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
      onCreate={createBook}
      onAddToMatch={addToMatch}
      onSkip={skip}
    />
  );

  const openManual = (values: Partial<BookPayload>) => {
    setManual((m) => ({ key: m.key + 1, values }));
    setTab("manual");
  };
  /** The EPUB's own cover is used when the book is added without a URL. */
  const fromEbook = (candidate: Candidate): BookPayload => ({
    ...fromCandidate(candidate),
    coverUrl: ebook?.coverUrl ? undefined : (candidate.coverUrl ?? undefined),
  });
  const lookupProps: LookupProps = {
    onNotRight: (candidate) => openManual(fromCandidate(candidate)),
    onManual: (entered) => {
      flow.prefillFormat(null);
      openManual(entered ? { isbns: [entered] } : {});
    },
    onFound: (candidate) => {
      flow.reset();
      flow.prefillFormat(candidate);
    },
    children: (candidate) => renderCandidateActions(candidate, fromCandidate),
  };

  return (
    <>
      <Stack.Screen options={{ title: t("add.title") }} />
      <Toolbar placement="left">
        <Toolbar.Button onPress={() => router.back()}>
          {t("common:form.cancel")}
        </Toolbar.Button>
      </Toolbar>
      <ModalScroll contentContainerStyle={styles.content}>
        <SegmentedControl
          label={t("add.title")}
          value={tab}
          options={[
            { value: "isbn", label: t("add.tabs.isbn") },
            { value: "search", label: t("add.tabs.search") },
            { value: "manual", label: t("add.tabs.manual") },
            { value: "upload", label: t("add.tabs.upload") },
          ]}
          onChange={(next) => {
            setInitialIsbn(undefined);
            setInitialTitle(undefined);
            setTab(next);
          }}
          lines={2}
        />
        {added && <Text style={styles.added}>{added}</Text>}
        {tab === "isbn" && (
          <IsbnLookup
            key={isbnKey}
            initialIsbn={isbnKey === 0 ? initialIsbn : undefined}
            {...lookupProps}
          />
        )}
        {tab === "search" && (
          <TitleSearch initialQuery={initialTitle} {...lookupProps} />
        )}
        {tab === "manual" && (
          <ManualEntry key={manual.key} values={manual.values}>
            {(payload, complete) => manualFooter(payload, complete)}
          </ManualEntry>
        )}
        {tab === "upload" && (
          <EbookUpload
            staged={ebook}
            onStaged={(staged) => {
              flow.reset();
              setEbook(staged);
            }}
            onNotRight={(candidate) => openManual(fromEbook(candidate))}
            onOpenBook={(bookId) => {
              router.dismissAll();
              openBook("/", bookId);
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
  const [selectedId, setSelectedId] = useState<string | null>(
    () => choices[0]?.book.id ?? null,
  );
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
          onSelect={setSelectedId}
          hasIsbn={candidate.isbn13 !== null}
        />
      )}
      {!selectedMatch && <GenreRow value={genreId} onChange={setGenreId} />}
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
      />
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
            disabled={flow.isPending}
            onPress={() => onCreate({ ...payload, genreId }, "add")}
          />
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
}: {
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
        <OwnershipFields value={flow.ownership} onChange={flow.setOwnership} />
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

type LookupProps = {
  /** "Not the right book?": correct the result by hand. */
  onNotRight: (candidate: Candidate) => void;
  /** Manual entry, with the ISBN when there is one. */
  onManual: (isbn?: string) => void;
  /** A book was found or picked. */
  onFound: (candidate: Candidate) => void;
  /** Where it goes and the add buttons for the chosen book. */
  children: (candidate: Candidate) => ReactNode;
};

/** Runs `run` once when the lookup opens with a value, as if it was entered. */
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

/** Look a book up by its ISBN. */
function IsbnLookup({
  initialIsbn,
  onNotRight,
  onManual,
  onFound,
  children,
}: LookupProps & {
  /** Fills the field with this ISBN and looks it up. */
  initialIsbn?: string;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("books");
  const errorMessage = useErrorMessage();
  const [isbn, setIsbn] = useState(initialIsbn ?? "");
  const lookup = useMutation({
    mutationFn: (value: string) => lookupIsbn(value.replace(/\s/g, "")),
    onSuccess: onFound,
  });
  useInitialRun(initialIsbn, lookup.mutate);
  const code = errorCode(lookup.error);
  const manual = (
    <SecondaryButton
      label={t("lookup.enterManually")}
      onPress={() => onManual(isbn.trim())}
    />
  );
  // The field's own text: the last keystrokes may not be in the state yet.
  const submit = (value = isbn) => {
    if (value.trim()) lookup.mutate(value);
  };

  return (
    <View style={styles.tab}>
      <View style={styles.searchRow}>
        <View style={styles.searchField}>
          <Field
            label={t("lookup.isbn")}
            value={isbn}
            onChangeText={setIsbn}
            keyboardType="numbers-and-punctuation"
            returnKeyType="search"
            autoCorrect={false}
            onSubmitEditing={(event) => submit(event.nativeEvent.text)}
          />
        </View>
        <RowButton
          label={t("lookup.lookUp")}
          disabled={lookup.isPending}
          onPress={() => submit()}
        />
      </View>
      {code === "invalid_isbn" && <RefusalText message={t("lookup.invalid")} />}
      {lookup.isPending && (
        <Text style={styles.muted}>{t("lookup.searching")}</Text>
      )}
      {code === "metadata_not_found" && (
        <Problem text={t("lookup.notFound")}>{manual}</Problem>
      )}
      {code === "metadata_unavailable" && (
        <Problem text={t("lookup.unavailable")}>
          <SecondaryButton
            label={t("lookup.tryAgain")}
            onPress={() => lookup.mutate(isbn)}
          />
          {manual}
        </Problem>
      )}
      {lookup.error &&
        ![
          "invalid_isbn",
          "metadata_not_found",
          "metadata_unavailable",
        ].includes(code ?? "") && (
          <RefusalText message={errorMessage(lookup.error)} />
        )}
      {lookup.data && (
        <>
          <CandidateCard
            candidate={lookup.data}
            onNotRight={() => lookup.data && onNotRight(lookup.data)}
          />
          {children(lookup.data)}
        </>
      )}
    </View>
  );
}

/** Search the catalogues by title or author and pick one of the results. */
function TitleSearch({
  initialQuery,
  onNotRight,
  onManual,
  onFound,
  children,
}: LookupProps & {
  /** Fills the field with this query and searches for it. */
  initialQuery?: string;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("books");
  const errorMessage = useErrorMessage();
  const [query, setQuery] = useState(initialQuery ?? "");
  const [chosen, setChosen] = useState<Candidate>();
  const search = useMutation({ mutationFn: searchCatalogues });
  useInitialRun(initialQuery, (value) => search.mutate(value.trim()));
  const code = errorCode(search.error);
  const manual = (
    <SecondaryButton
      label={t("lookup.enterManually")}
      onPress={() => onManual()}
    />
  );
  const submit = (value = query) => {
    setChosen(undefined);
    if (value.trim()) search.mutate(value.trim());
  };

  return (
    <View style={styles.tab}>
      <View style={styles.searchRow}>
        <View style={styles.searchField}>
          <Field
            label={t("lookup.query")}
            value={query}
            onChangeText={setQuery}
            maxLength={200}
            returnKeyType="search"
            autoCorrect={false}
            onSubmitEditing={(event) => submit(event.nativeEvent.text)}
          />
        </View>
        <RowButton
          label={t("lookup.search")}
          disabled={search.isPending}
          onPress={() => submit()}
        />
      </View>
      {search.isPending && (
        <Text style={styles.muted}>{t("lookup.searching")}</Text>
      )}
      {code === "metadata_unavailable" && (
        <Problem text={t("lookup.unavailable")}>
          <SecondaryButton
            label={t("lookup.tryAgain")}
            onPress={() => search.mutate(query.trim())}
          />
          {manual}
        </Problem>
      )}
      {search.error && code !== "metadata_unavailable" && (
        <RefusalText message={errorMessage(search.error)} />
      )}
      {search.data?.length === 0 && (
        <Problem text={t("lookup.noResults")}>{manual}</Problem>
      )}
      {chosen ? (
        <>
          <CandidateCard
            candidate={chosen}
            onNotRight={() => onNotRight(chosen)}
          />
          {children(chosen)}
        </>
      ) : (
        search.data &&
        search.data.length > 0 && (
          <View accessibilityLabel={t("lookup.results")}>
            {search.data.map((candidate, index) => (
              <Pressable
                // A result list is replaced as a whole, never reordered, and
                // results without an ISBN have nothing else unique.
                // biome-ignore lint/suspicious/noArrayIndexKey: see above
                key={index}
                accessibilityRole="button"
                onPress={() => {
                  setChosen(candidate);
                  onFound(candidate);
                }}
                style={({ pressed }) => [
                  styles.result,
                  pressed && styles.resultPressed,
                ]}
              >
                <BookCover
                  id={candidate.isbn13 ?? candidate.title}
                  title={candidate.title}
                  authors={candidate.authors}
                  thumbnailUrl={null}
                  previewUrl={candidate.coverPreviewUrl}
                  size="spine"
                  width={28}
                />
                <View style={styles.resultText}>
                  <Text style={styles.resultTitle}>{candidate.title}</Text>
                  <Text style={styles.resultDetail}>
                    {[candidate.authors.join(", "), candidate.publishedYear]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        )
      )}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { ...readableColumn, padding: 20, paddingBottom: 32, gap: 20 },
    tab: { gap: 20 },
    footer: { gap: 12 },
    withFile: { gap: 4, alignItems: "flex-start" },
    searchRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
    searchField: { flex: 1 },
    text: { fontSize: 14, lineHeight: 20, color: colors.ink },
    muted: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    added: { fontSize: 14, lineHeight: 20, color: colors.accent },
    notice: {
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderRadius: 12,
      backgroundColor: colors.sidebar,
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
      paddingHorizontal: 8,
      paddingVertical: 8,
      borderRadius: 8,
    },
    resultPressed: { backgroundColor: colors.sidebar },
    resultText: { flex: 1 },
    resultTitle: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
    resultDetail: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  }),
);
