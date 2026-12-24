import { useMutation } from "@tanstack/react-query";
import { router, useLocalSearchParams, usePathname } from "expo-router";
import { Trans, useTranslation } from "react-i18next";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { missingItems } from "../../data/book-actions.ts";
import { type BookDetail, getBook } from "../../data/library.ts";
import { removeBooks } from "../../data/queue.ts";
import { useFormat } from "../../format.ts";
import { fonts } from "../../theme.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useGenreName } from "../genres/genre-name.ts";
import { showSeriesInLibrary } from "../library/library-query.ts";
import { BookMarks } from "../marks/book-marks.tsx";
import { SharedHighlights } from "../marks/shared-highlights.tsx";
import { useMiniPlayerInset } from "../player/mini-player.tsx";
import { HouseholdReading, YourReading } from "../reading/book-reading.tsx";
import { callServer, errorCode, useErrorMessage } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { useSession } from "../session/session.ts";
import { useAnnounce } from "../shell/announce.tsx";
import { RowButton, TextButton } from "../shell/form-controls.tsx";
import {
  largeTextScale,
  readableColumn,
  twoColumnMinWidth,
} from "../shell/layout.ts";
import { useCloseWhileOpen } from "../shell/only-while-open.ts";
import { usePaneWidth } from "../shell/pane-width.tsx";
import { Toolbar } from "../shell/toolbar";
import { refresh, useServerReachable } from "../sync/refresh.ts";
import { saveChange } from "../sync/save-change.ts";
import { BookCover } from "./book-cover.tsx";
import { isbnText, shownRows } from "./book-details.ts";
import { Copies } from "./copies-section.tsx";
import { useDescription } from "./description.tsx";
import { type EbookUpload, useEbookUpload } from "./ebook-section.tsx";
import { Files } from "./files-section.tsx";
import { FormatSymbol } from "./format-symbol.tsx";
import { Section } from "./section.tsx";
import { sourceNames } from "./source-names.ts";

/**
 * A book of the Library, read from the phone's copy: its header with the
 * description's first lines, its files to read or listen to, then your and
 * the household's reading, then its copies. Reading
 * status and progress, lending, returning and removing the book from the
 * library work offline; editing, covers,
 * copies, e-book files, the start date and clearing the status need the
 * server.
 */
export function BookScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // Removing a copy or a file may answer after the page was left.
  const close = useCloseWhileOpen();
  return <BookPage id={id} onLeave={close} />;
}

/**
 * The book's page as a route, with its buttons in the navigation bar, or
 * `inPane` beside a list, with them in a row at the top. `onLeave` closes
 * it, as the book is gone.
 */
export function BookPage({
  id,
  inPane = false,
  onLeave,
}: {
  id: string;
  inPane?: boolean;
  onLeave: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("books");
  const twoColumns = usePaneWidth() >= twoColumnMinWidth;
  const userId = useSession().user?.id ?? "";
  const book = useLocalData((db) => getBook(db, id, userId));
  const miniInset = useMiniPlayerInset();
  const ebookUpload = useEbookUpload(id, book?.files ?? []);

  if (!book) {
    return (
      <View style={styles.notFound}>
        <Text style={styles.muted}>{t("page.notFound")}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={onLeave}
          style={styles.link}
        >
          <Text style={styles.linkText}>{t("page.backToLibrary")}</Text>
        </Pressable>
      </View>
    );
  }

  // Keyed, so that another book in the pane starts with its own header.
  const header = <BookHeader key={book.id} book={book} />;
  const files = <Files book={book} upload={ebookUpload} onLeave={onLeave} />;
  const yourReading = <YourReading book={book} onLeave={onLeave} />;
  const household = (
    <>
      <HouseholdReading book={book} />
      <SharedHighlights bookId={book.id} />
      <BookMarks book={book} />
    </>
  );
  const contents = (
    <BookContents book={book} ebookUpload={ebookUpload} onLeave={onLeave} />
  );

  return (
    <>
      {!inPane && <BookToolbar book={book} />}
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.content, { marginBottom: miniInset }]}
      >
        {inPane && <PaneButtons book={book} />}
        {twoColumns ? (
          <View style={styles.columns}>
            <View style={styles.column}>
              {header}
              {files}
              {yourReading}
              {household}
            </View>
            <View style={styles.column}>{contents}</View>
          </View>
        ) : (
          <View style={styles.singleColumn}>
            {header}
            {files}
            {yourReading}
            {household}
            {contents}
          </View>
        )}
      </ScrollView>
    </>
  );
}

/** "Edit", the book page's button in the navigation bar or in a pane. */
function useEditBook(book: BookDetail) {
  const pathname = usePathname();
  const reachable = useServerReachable();
  return {
    disabled: !reachable,
    edit: () =>
      router.push({
        pathname: "/edit-book",
        params: { bookId: book.id, from: pathname },
      }),
  };
}

/** "Edit" in the navigation bar, as the web's top bar at phone width. */
function BookToolbar({ book }: { book: BookDetail }) {
  const { t } = useTranslation("books");
  const { disabled, edit } = useEditBook(book);

  return (
    <Toolbar placement="right">
      <Toolbar.Button disabled={disabled} onPress={edit}>
        {t("page.edit")}
      </Toolbar.Button>
    </Toolbar>
  );
}

/** The same button in a pane, which has no navigation bar of its own. */
function PaneButtons({ book }: { book: BookDetail }) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("books");
  const { disabled, edit } = useEditBook(book);

  return (
    <View style={styles.paneButtons}>
      <TextButton label={t("page.edit")} disabled={disabled} onPress={edit} />
    </View>
  );
}

function BookHeader({ book }: { book: BookDetail }) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("books");
  const format = useFormat();
  const reachable = useServerReachable();
  const length = book.duration ? format.length(book.duration) : null;
  const facts = [
    book.publishedYear,
    book.pageCount && t("page.pages", { count: book.pageCount }),
    length,
    book.language && format.language(book.language),
  ].filter(Boolean);
  // The length stands behind a pictogram, so the line is read in words.
  const spoken = facts
    .map((fact) => (fact === length ? t("page.length", { length }) : fact))
    .join(", ");
  const description = useDescription(book.description);

  return (
    <View style={styles.headerBlock}>
      {!reachable && <NeedsServerHint />}
      <View style={styles.header}>
        <View style={styles.coverColumn}>
          <BookCover
            id={book.id}
            title={book.title}
            authors={book.authors}
            thumbnailUrl={book.thumbnailUrl}
            coverUrl={book.coverUrl}
            size="page"
            width={108}
          />
          {!book.coverUrl && book.isbns.length > 0 && (
            <CoverLookup bookId={book.id} reachable={reachable} />
          )}
        </View>
        <View style={styles.headerText}>
          <Text style={styles.title} accessibilityRole="header">
            {book.title}
          </Text>
          {book.subtitle && (
            <Text style={styles.subtitle}>{book.subtitle}</Text>
          )}
          <Text style={styles.authors}>{book.authors.join(", ")}</Text>
          {book.series && <SeriesLine series={book.series} />}
          {facts.length > 0 && (
            <View
              style={styles.factsLine}
              accessible
              accessibilityLabel={spoken}
            >
              {facts.map((fact, index) => (
                <View key={String(fact)} style={styles.fact}>
                  {index > 0 && <Text style={styles.facts}>·</Text>}
                  {fact === length && (
                    <FormatSymbol
                      format="audiobook"
                      size={14}
                      color={colors.inkMuted}
                    />
                  )}
                  <Text style={styles.facts}>{fact}</Text>
                </View>
              ))}
            </View>
          )}
          {description.beside}
        </View>
      </View>
      {description.below}
    </View>
  );
}

/**
 * "Book 2 of Harry Potter", as the web's, which opens the Library with that
 * series's books by number. The whole line is the target, reaching beyond
 * it, as the name alone would be too small to tap.
 */
function SeriesLine({ series }: { series: NonNullable<BookDetail["series"]> }) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("series");
  const name = <Text style={styles.seriesName} />;
  return (
    <Pressable
      accessibilityRole="link"
      hitSlop={{ top: 12, bottom: 12 }}
      onPress={() => {
        showSeriesInLibrary(series.id);
        // Back to the Library's list, also from another tab; beside that
        // list, where the book may be shown, this stays where it is.
        router.dismissTo("/");
      }}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <Text style={styles.series}>
        {series.position !== null ? (
          <Trans
            t={t}
            i18nKey="bookOf"
            values={{ position: series.position, name: series.name }}
            components={{ 1: name }}
          />
        ) : (
          <Trans
            t={t}
            i18nKey="partOf"
            values={{ name: series.name }}
            components={{ 1: name }}
          />
        )}
      </Text>
    </Pressable>
  );
}

/** "Look for a cover" under a book without one, as the web's. */
function CoverLookup({
  bookId,
  reachable,
}: {
  bookId: string;
  reachable: boolean;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("books");
  const errorMessage = useErrorMessage();
  const lookUp = useMutation({
    mutationFn: async () => {
      await callServer((api) =>
        api.books[":id"].cover.lookup.$post({ param: { id: bookId } }),
      );
      await refresh();
    },
  });
  const code = errorCode(lookUp.error);
  const failure =
    lookUp.error &&
    (code === "cover_not_found"
      ? t("page.coverNotFound")
      : code === "metadata_unavailable"
        ? t("lookup.unavailable")
        : errorMessage(lookUp.error));
  useAnnounce(failure);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !reachable || lookUp.isPending }}
        disabled={!reachable || lookUp.isPending}
        onPress={() => lookUp.mutate()}
        style={({ pressed }) => [styles.lookUp, pressed && styles.pressed]}
      >
        <Text
          style={[
            styles.lookUpLabel,
            (!reachable || lookUp.isPending) && styles.lookUpDisabled,
          ]}
        >
          {t("page.lookUpCover")}
        </Text>
      </Pressable>
      {failure && <Text style={styles.lookUpStatus}>{failure}</Text>}
    </>
  );
}

/**
 * The copies the book has, buttons adding what it lacks, and its details.
 */
function BookContents({
  book,
  ebookUpload,
  onLeave,
}: {
  book: BookDetail;
  ebookUpload: EbookUpload;
  onLeave: () => void;
}) {
  return (
    <>
      <Copies book={book} onLeave={onLeave} />
      <MissingActions book={book} ebookUpload={ebookUpload} />
      <Details book={book} />
      <RemoveBook book={book} onLeave={onLeave} />
    </>
  );
}

/** "Add a copy" and "Add e-book", for what the book has nothing of. */
function MissingActions({
  book,
  ebookUpload,
}: {
  book: BookDetail;
  ebookUpload: EbookUpload;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("books");
  const reachable = useServerReachable();
  const items = missingItems(book);
  if (items.length === 0) return null;

  const buttons = {
    copy: (
      <TextButton
        label={t("copies.add")}
        disabled={!reachable}
        onPress={() =>
          router.push({ pathname: "/add-copy", params: { bookId: book.id } })
        }
      />
    ),
    ebook: (
      <RowButton
        icon={<FormatSymbol format="ebook" size={16} />}
        label={ebookUpload.pending ? t("ebook.uploading") : t("ebook.add")}
        disabled={!reachable || ebookUpload.pending}
        onPress={ebookUpload.choose}
      />
    ),
  };

  return (
    <View style={styles.missing}>
      <View style={styles.missingRow}>
        {items.map((item) => (
          <View key={item}>{buttons[item]}</View>
        ))}
      </View>
      {items.includes("ebook") && ebookUpload.error}
      {!reachable && <NeedsServerHint />}
    </View>
  );
}

function Details({ book }: { book: BookDetail }) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["books", "genres"]);
  const format = useFormat();
  const genreName = useGenreName();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale > largeTextScale;
  const rows = shownRows([
    [t("genres:genre"), book.genre ? genreName(book.genre) : null],
    [t("details.isbn"), isbnText(book.isbns)],
    [
      t("details.added"),
      book.createdBy
        ? t("details.addedBy", {
            date: format.date(book.createdAt),
            name: book.createdBy.name,
          })
        : format.date(book.createdAt),
    ],
    [
      t("details.metadata"),
      book.sources.length > 0
        ? format.list(sourceNames(t, book.sources))
        : t("details.manual"),
    ],
  ]);

  return (
    <Section title={t("details.title")}>
      <View style={styles.details}>
        {rows.map(([label, value]) => (
          <View
            key={label}
            style={stacked ? styles.detailStacked : styles.detail}
          >
            <Text
              style={stacked ? styles.detailLabelStacked : styles.detailLabel}
            >
              {label}
            </Text>
            <Text
              style={[styles.detailValue, stacked && styles.detailValueStacked]}
            >
              {value}
            </Text>
          </View>
        ))}
      </View>
    </Section>
  );
}

/**
 * "Remove from library…": asks as the web does, then removes the book with
 * all its copies and files, offline too. A book somebody has read or
 * borrowed stays in the reading histories.
 */
function RemoveBook({
  book,
  onLeave,
}: {
  book: BookDetail;
  onLeave: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["books", "common"]);
  const format = useFormat();
  const copies = book.copies.length;
  const ebook = book.files.some((file) => file.format !== "audio");
  const audiobook = book.files.some((file) => file.format === "audio");
  const what = [
    copies > 0 && t("remove.copies", { count: copies }),
    ebook && t("remove.ebooks", { count: 1 }),
    audiobook && t("remove.audiobooks", { count: 1 }),
  ].filter((part): part is string => Boolean(part));
  const summary = [
    t("remove.summary", { count: 1 }),
    what.length > 0 && t("remove.with", { what: format.list(what) }),
  ]
    .filter(Boolean)
    .join(" ");

  const remove = () => {
    const refused = saveChange((db, actor) =>
      removeBooks(db, actor, {
        bookIds: [book.id],
        only: {
          copyIds: book.copies.map((copy) => copy.id),
          files: book.files.map(({ id, createdAt }) => ({ id, createdAt })),
        },
      }),
    );
    if (refused === "copy_lent") {
      Alert.alert(t("remove.lent", { title: book.title }));
    } else {
      // Removed, or already gone from the copy.
      onLeave();
    }
  };
  const confirm = () =>
    Alert.alert(
      t("remove.title", { count: 1 }),
      `${summary}\n\n${t("remove.history")}`,
      [
        { text: t("common:form.cancel"), style: "cancel" },
        { text: t("remove.submit"), style: "destructive", onPress: remove },
      ],
    );

  return (
    <View style={styles.remove}>
      <TextButton label={t("remove.action")} danger onPress={confirm} />
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { padding: 16, paddingBottom: 32, gap: 24 },
    singleColumn: { ...readableColumn, gap: 24 },
    columns: { flexDirection: "row", alignItems: "flex-start", gap: 32 },
    column: { flex: 1, gap: 24 },
    remove: { alignItems: "flex-start" },
    paneButtons: { flexDirection: "row", justifyContent: "flex-end" },
    headerBlock: { gap: 16 },
    header: { flexDirection: "row", alignItems: "flex-start", gap: 16 },
    coverColumn: { width: 108, alignItems: "center", gap: 2 },
    headerText: { flex: 1, gap: 4, paddingTop: 4 },
    title: {
      fontFamily: fonts.title,
      fontSize: 24,
      lineHeight: 29,
      color: colors.ink,
    },
    subtitle: { fontSize: 16, lineHeight: 24, color: colors.inkMuted },
    authors: { fontSize: 16, lineHeight: 22, color: colors.ink },
    series: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    seriesName: { fontWeight: "500", color: colors.accent },
    factsLine: { flexDirection: "row", flexWrap: "wrap", columnGap: 4 },
    fact: { flexDirection: "row", alignItems: "center", gap: 4 },
    facts: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    missing: { gap: 8 },
    missingRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      columnGap: 16,
      rowGap: 8,
    },
    lookUp: { minHeight: 44, justifyContent: "center" },
    pressed: { opacity: 0.5 },
    lookUpLabel: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.accent,
      textAlign: "center",
    },
    lookUpDisabled: { color: colors.control },
    lookUpStatus: {
      fontSize: 13,
      lineHeight: 18,
      color: colors.inkMuted,
      textAlign: "center",
    },
    details: { gap: 8 },
    detail: { flexDirection: "row", gap: 16 },
    detailLabel: {
      width: 110,
      fontSize: 14,
      lineHeight: 20,
      color: colors.inkMuted,
    },
    detailStacked: { gap: 2 },
    detailLabelStacked: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.inkMuted,
    },
    detailValueStacked: { flex: 0 },
    detailValue: {
      flex: 1,
      fontSize: 14,
      lineHeight: 20,
      color: colors.ink,
      fontVariant: ["tabular-nums"],
    },
    notFound: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      padding: 24,
    },
    muted: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.inkMuted,
      textAlign: "center",
    },
    link: { minHeight: 44, justifyContent: "center" },
    linkText: { fontSize: 14, fontWeight: "600", color: colors.accent },
  }),
);
