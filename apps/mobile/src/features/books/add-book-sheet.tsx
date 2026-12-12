import { useMutation } from "@tanstack/react-query";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { type ReactNode, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { getToAdd, removeToAdd } from "../../data/to-add.ts";
import { useFormat } from "../../format.ts";
import { localDb } from "../../local-db.ts";
import { colors } from "../../theme.ts";
import {
  Field,
  PrimaryButton,
  RowButton,
  SecondaryButton,
  TextButton,
} from "../connect/form-controls.tsx";
import { GenreRow } from "../genres/genre-row.tsx";
import { toOwnership } from "../scan/destination.ts";
import { errorCode, useErrorMessage } from "../server/call.ts";
import { readableColumn } from "../shell/layout.ts";
import { SegmentedControl } from "../shell/segmented-control.tsx";
import { RefusalText } from "../shell/sheet.tsx";
import { Toolbar } from "../shell/toolbar";
import {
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
import { AddQuestion, KnownBook } from "./add-question.tsx";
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
 * with it; `entry` is a book of the "To add" list, whose choice of where it
 * goes is filled in and which leaves the list once added; `own` is
 * "borrowed" to start with a book someone lent us.
 */
export function AddBookSheet() {
  const params = useLocalSearchParams<{
    isbn?: string;
    entry?: string;
    own?: string;
  }>();
  const { t } = useTranslation(["books", "common"]);
  const format = useFormat();
  const bookErrorMessage = useBookErrorMessage();
  const [entry] = useState(() =>
    params.entry ? getToAdd(localDb, Number(params.entry)) : null,
  );
  const isbn = entry?.isbn13 ?? params.isbn;
  const [tab, setTab] = useState<Tab>(isbn ? "manual" : "isbn");
  const [isbnKey, setIsbnKey] = useState(0);
  const [manual, setManual] = useState<{
    key: number;
    values: Partial<BookPayload>;
  }>(() => ({ key: 0, values: isbn ? { isbns: [isbn] } : {} }));
  /** An e-book file the book is added with, instead of an ownership. */
  const [ebook, setEbook] = useState<Staged>();
  const [intent, setIntent] = useState<Intent>("add");
  const [added, setAdded] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const unlisted = useRef(false);

  const startNext = () => {
    flow.skip();
    setEbook(undefined);
    setTab("isbn");
    setIsbnKey((key) => key + 1);
  };

  const flow = useAddBook({
    initial: entry
      ? toOwnership(entry.destination)
      : params.own === "borrowed"
        ? borrowed
        : undefined,
    ebook,
    onAdded: (message, known) => {
      reportAdded(message);
      setEbook(undefined);
      if (entry && !unlisted.current) {
        unlisted.current = true;
        removeToAdd(localDb, entry.seq);
      }
      if (intent === "add") {
        if (known) setNotice(message);
        else router.back();
        return;
      }
      setAdded(message);
      startNext();
    },
  });
  const skip = () => (intent === "add" ? router.back() : startNext());

  const submit = (payload: BookPayload, next: Intent) => {
    setIntent(next);
    setAdded(undefined);
    flow.submit(payload);
  };

  const footer = (payload: () => BookPayload, complete = true) => (
    <View style={styles.footer}>
      {ebook ? (
        <View style={styles.withFile}>
          <Text style={styles.text}>
            {t("upload.withFile", {
              name: ebook.name,
              size: format.fileSize(ebook.size),
            })}
          </Text>
          <TextButton
            label={t("upload.removeFile")}
            onPress={() => setEbook(undefined)}
          />
        </View>
      ) : (
        <OwnershipFields value={flow.ownership} onChange={flow.setOwnership} />
      )}
      <RefusalText
        message={flow.personMissing ? t("add.choosePerson") : null}
      />
      <RefusalText message={flow.error ? bookErrorMessage(flow.error) : null} />
      <PrimaryButton
        label={t("add.submitNext")}
        busy={flow.isPending && intent === "next"}
        disabled={!complete || flow.isPending}
        onPress={() => submit(payload(), "next")}
      />
      <SecondaryButton
        label={t("add.submit")}
        disabled={!complete || flow.isPending}
        onPress={() => submit(payload(), "add")}
      />
    </View>
  );

  const addFound = (candidate: Candidate) => (
    <FoundFooter
      key={`${candidate.isbn13}${candidate.title}`}
      candidate={candidate}
    >
      {(genreId) => footer(() => ({ ...fromCandidate(candidate), genreId }))}
    </FoundFooter>
  );

  const openManual = (values: Partial<BookPayload>) => {
    setManual((m) => ({ key: m.key + 1, values }));
    setTab("manual");
  };
  /** The EPUB's own cover is used when the book is added without a URL. */
  const fromEbook = (candidate: Candidate): BookPayload => ({
    ...fromCandidate(candidate),
    coverUrl: ebook?.fileCoverUrl
      ? undefined
      : (candidate.coverUrl ?? undefined),
  });
  const lookupProps: LookupProps = {
    onNotRight: (candidate) => openManual(fromCandidate(candidate)),
    onManual: (isbn) => {
      flow.prefillFormat(null);
      openManual(isbn ? { isbns: [isbn] } : {});
    },
    onFound: flow.prefillFormat,
    children: addFound,
  };

  let content: ReactNode;
  if (notice) {
    content = (
      <>
        <Text style={styles.text} accessibilityLiveRegion="polite">
          {notice}
        </Text>
        <PrimaryButton label={t("add.close")} onPress={() => router.back()} />
      </>
    );
  } else if (flow.question?.code === "format_exists" && ebook) {
    const { question } = flow;
    content = (
      <KnownBook
        bookId={question.bookId}
        title={t("upload.replaceTitle", { format: ebook.format.toUpperCase() })}
      >
        <Text style={styles.text}>{t("upload.replaceText")}</Text>
        <RefusalText
          message={flow.error ? bookErrorMessage(flow.error) : null}
        />
        <View style={styles.footer}>
          <PrimaryButton
            label={t("upload.replace")}
            busy={flow.isPending}
            onPress={() => flow.answer({ replace: true })}
          />
          <SecondaryButton
            label={t("upload.skip")}
            disabled={flow.isPending}
            onPress={skip}
          />
        </View>
      </KnownBook>
    );
  } else if (flow.question) {
    content = <AddQuestion flow={flow} onSkip={skip} />;
  } else {
    content = (
      <>
        <SegmentedControl
          label={t("add.title")}
          value={tab}
          options={[
            { value: "isbn", label: t("add.tabs.isbn") },
            { value: "search", label: t("add.tabs.search") },
            { value: "manual", label: t("add.tabs.manual") },
            { value: "upload", label: t("add.tabs.upload") },
          ]}
          onChange={setTab}
          lines={2}
        />
        {added && (
          <Text style={styles.added} accessibilityLiveRegion="polite">
            {added}
          </Text>
        )}
        {tab === "isbn" && <IsbnLookup key={isbnKey} {...lookupProps} />}
        {tab === "search" && <TitleSearch {...lookupProps} />}
        {tab === "manual" && (
          <ManualEntry key={manual.key} values={manual.values}>
            {(payload, complete) => footer(payload, complete)}
          </ManualEntry>
        )}
        {tab === "upload" && (
          <EbookUpload
            staged={ebook}
            onStaged={setEbook}
            onNotRight={(candidate) => openManual(fromEbook(candidate))}
            onOpenBook={(bookId) => {
              router.dismissAll();
              router.push({ pathname: "/books/[id]", params: { id: bookId } });
            }}
          >
            {(candidate) => (
              <FoundFooter
                key={`${candidate.isbn13}${candidate.title}`}
                candidate={candidate}
              >
                {(genreId) =>
                  footer(() => ({ ...fromEbook(candidate), genreId }))
                }
              </FoundFooter>
            )}
          </EbookUpload>
        )}
      </>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: t("add.title") }} />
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

/** The genre for a book a lookup found, prefilled with the guess. */
function FoundFooter({
  candidate,
  children,
}: {
  candidate: Candidate;
  children: (genreId: string | null) => ReactNode;
}) {
  const [genreId, setGenreId] = useState(candidate.genreId);
  return (
    <>
      {!candidate.bookId && <GenreRow value={genreId} onChange={setGenreId} />}
      {children(genreId)}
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

/** Look a book up by its ISBN. */
function IsbnLookup({ onNotRight, onManual, onFound, children }: LookupProps) {
  const { t } = useTranslation("books");
  const errorMessage = useErrorMessage();
  const [isbn, setIsbn] = useState("");
  const lookup = useMutation({
    mutationFn: (value: string) => lookupIsbn(value.replace(/\s/g, "")),
    onSuccess: onFound,
  });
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
function TitleSearch({ onNotRight, onManual, onFound, children }: LookupProps) {
  const { t } = useTranslation("books");
  const errorMessage = useErrorMessage();
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<Candidate>();
  const search = useMutation({ mutationFn: searchCatalogues });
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

/** A lookup that found nothing, with what to do instead. */
export function Problem({
  text,
  children,
}: {
  text: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.problem}>
      <Text style={styles.text} accessibilityRole="alert">
        {text}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { ...readableColumn, padding: 20, paddingBottom: 32, gap: 20 },
  tab: { gap: 20 },
  footer: { gap: 12 },
  withFile: { gap: 4, alignItems: "flex-start" },
  searchRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  searchField: { flex: 1 },
  text: { fontSize: 14, lineHeight: 20, color: colors.ink },
  muted: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
  added: { fontSize: 14, lineHeight: 20, color: colors.accent },
  problem: { gap: 12 },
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
});
