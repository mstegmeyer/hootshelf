import {
  router,
  useFocusEffect,
  useLocalSearchParams,
  useNavigation,
  usePathname,
} from "expo-router";
import { useEffect, useRef } from "react";
import { Trans, useTranslation } from "react-i18next";
import {
  Alert,
  type HostInstance,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { type BookDetail, getBook } from "../../data/library.ts";
import { noteLookedAt } from "../../data/looked-at.ts";
import { removeBooks } from "../../data/queue.ts";
import { useFormat } from "../../format.ts";
import { localDb } from "../../local-db.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useGenreName } from "../genres/genre-name.ts";
import {
  showNarratorInLibrary,
  showSeriesInLibrary,
} from "../library/library-query.ts";
import { BookLoans } from "../loans/book-loans.tsx";
import { BookMarks } from "../marks/book-marks.tsx";
import { SharedHighlights } from "../marks/shared-highlights.tsx";
import { usePageEnd } from "../player/mini-player.tsx";
import { HouseholdReading, YourReading } from "../reading/book-reading.tsx";
import { takeGone } from "../reading/take-back.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { useSession } from "../session/session.ts";
import { useAboveKeyboard } from "../shell/above-keyboard.ts";
import { openLibrary } from "../shell/chosen-book.ts";
import { TextButton } from "../shell/form-controls.tsx";
import { HeldRow } from "../shell/held-row.tsx";
import {
  largeTextScale,
  readableColumn,
  twoColumnMinWidth,
} from "../shell/layout.ts";
import { useCloseWhileOpen } from "../shell/only-while-open.ts";
import { usePaneWidth } from "../shell/pane-width.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { titleFont } from "../shell/title-font.ts";
import { Toolbar } from "../shell/toolbar";
import { useServerReachable } from "../sync/refresh.ts";
import { saveChange } from "../sync/save-change.ts";
import { BookCover } from "./book-cover.tsx";
import { isbnText, shownRows } from "./book-details.ts";
import { CopiesAndFiles } from "./copies-and-files.tsx";
import { CoverPencil } from "./cover-pencil.tsx";
import { useDescription } from "./description.tsx";
import { useEbookUpload } from "./ebook-section.tsx";
import { FormatSymbol } from "./format-symbol.tsx";
import {
  dropCopies,
  removalOf,
  useHoldBook,
  useIsLeaving,
  useIsUploading,
} from "./hold-removal.ts";
import { OpenActions } from "./open-actions.tsx";
import { heldBook } from "./removal.ts";
import { Section } from "./section.tsx";
import { sourceNames } from "./source-names.ts";

/**
 * A book of the Library, read from the phone's copy: its header with the
 * description's first lines and the buttons opening it, then your and the
 * household's reading, then its copies and files. Reading status and
 * progress, lending, returning and removing the book from the library work
 * offline; editing, covers, copies, e-book files, the start date and clearing
 * the status need the server.
 */
export function BookScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const navigation = useNavigation();
  return (
    <BookPage
      key={id}
      id={id}
      onLeave={() => {
        // Otherwise it would close the page that was opened over this one.
        if (navigation.isFocused()) router.back();
      }}
    />
  );
}

/**
 * The book's page as a route, with its buttons in the navigation bar, or
 * `inPane` beside a list, with them in a row at the top. `onLeave` closes
 * it, as the book is gone.
 */
export function BookPage({
  id,
  inPane = false,
  onLeave: close,
}: {
  id: string;
  inPane?: boolean;
  onLeave: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("books");
  // The server answers a deletion long after it was pressed.
  const onLeave = useCloseWhileOpen(close);
  // The moment of a finished book, over this page, may have removed the book.
  useFocusEffect(() => {
    if (takeGone(id)) close();
  });
  const twoColumns = usePaneWidth() >= twoColumnMinWidth;
  const userId = useSession().user?.id ?? "";
  const book = useLocalData((db) => getBook(db, id, userId));
  useEffect(() => noteLookedAt(localDb, id), [id]);
  const ebookUpload = useEbookUpload(id, book?.files ?? []);
  const aboveKeyboard = useAboveKeyboard();
  const { inset, scroll } = usePageEnd(aboveKeyboard.onScroll);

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
  const header = (
    <>
      <BookHeader key={book.id} book={book} />
      <OpenActions book={book} />
    </>
  );
  const yourReading = <YourReading book={book} onLeave={onLeave} />;
  const household = (
    <>
      <HouseholdReading book={book} />
      <SharedHighlights bookId={book.id} />
      <BookMarks book={book} />
    </>
  );
  const contents = (
    <>
      <CopiesAndFiles book={book} upload={ebookUpload} onLeave={onLeave} />
      <BookLoans bookId={book.id} />
      <Details book={book} />
      <RemoveBook book={book} onLeave={onLeave} />
    </>
  );

  return (
    <>
      {!inPane && <BookToolbar book={book} />}
      <ScrollView
        {...aboveKeyboard}
        {...scroll}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.content, { paddingBottom: 32 + inset }]}
      >
        {inPane && <PaneButtons book={book} />}
        {twoColumns ? (
          <View style={styles.columns}>
            <View style={styles.column}>
              {header}
              {yourReading}
              {household}
            </View>
            <View style={styles.column}>{contents}</View>
          </View>
        ) : (
          <View style={styles.singleColumn}>
            {header}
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
  const isLeaving = useIsLeaving(book);
  return {
    disabled: !reachable || isLeaving,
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
  const isLeaving = useIsLeaving(book);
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
        <CoverPencil
          size="page"
          disabled={!reachable || isLeaving}
          onPress={() =>
            router.push({
              pathname: "/choose-cover",
              params: { bookId: book.id },
            })
          }
        >
          <BookCover
            id={book.id}
            title={book.title}
            authors={book.authors}
            thumbnailUrl={book.thumbnailUrl}
            coverUrl={book.coverUrl}
            size="page"
            width={108}
          />
        </CoverPencil>
        <View style={styles.headerText}>
          <Text style={styles.title} accessibilityRole="header">
            {book.title}
          </Text>
          {book.subtitle && (
            <Text style={styles.subtitle}>{book.subtitle}</Text>
          )}
          <Text style={styles.authors}>{book.authors.join(", ")}</Text>
          {book.narrators.length > 0 && (
            <NarratorsLine narrators={book.narrators} />
          )}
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

/** "Read by" with the narrators, each of whom opens the Library. */
function NarratorsLine({ narrators }: { narrators: string[] }) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("books");
  return (
    <View style={styles.narrators}>
      <Text style={[styles.series, styles.narrator]}>{t("page.readBy")}</Text>
      {narrators.map((name, index) => (
        <Pressable
          key={name}
          accessibilityRole="link"
          accessibilityLabel={name}
          onPress={() => {
            showNarratorInLibrary(name);
            openLibrary();
          }}
          style={({ pressed }) => [styles.narrator, pressed && styles.pressed]}
        >
          <Text style={styles.series}>
            <Text style={styles.seriesName}>{name}</Text>
            {index < narrators.length - 1 && ","}
          </Text>
        </Pressable>
      ))}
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
        openLibrary();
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
 * "Remove from library": removes the book with all its copies and files,
 * offline too. As on the web, it asks only when files are deleted with it, and
 * otherwise offers "Undo", also here for whoever opens the book again. A book
 * somebody has read or borrowed stays in the reading histories.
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
  const hold = useHoldBook();
  const isUploading = useIsUploading(book.id);
  const button = useRef<HostInstance>(null);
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

  const tellLent = () =>
    showSnackbar({
      message: t("remove.lent", { title: book.title }),
      tone: "error",
    });
  const remove = () => {
    const refused = saveChange((db, actor) =>
      removeBooks(db, actor, removalOf(book)),
    );
    if (refused === "copy_lent") return tellLent();
    // Removed, or already gone from the copy.
    dropCopies(book);
    onLeave();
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

  const asks = book.files.length > 0;
  const press = () => {
    if (book.copies.some((copy) => copy.loan)) return tellLent();
    if (asks) return confirm();
    hold(book);
    onLeave();
  };

  return (
    <HeldRow
      held={heldBook(book.id)}
      label={t("copies.removedBook", { title: book.title })}
      nameRef={button}
    >
      <View style={styles.remove}>
        <TextButton
          ref={button}
          label={t(asks ? "remove.action" : "remove.actionNow")}
          danger
          disabled={isUploading}
          onPress={press}
        />
        {isUploading && (
          <Text style={styles.hint}>{t("ebook.staysMeanwhile")}</Text>
        )}
      </View>
    </HeldRow>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { padding: 16, gap: 24 },
    singleColumn: { ...readableColumn, gap: 24 },
    columns: { flexDirection: "row", alignItems: "flex-start", gap: 32 },
    column: { flex: 1, gap: 24 },
    remove: { alignItems: "flex-start" },
    paneButtons: { flexDirection: "row", justifyContent: "flex-end" },
    headerBlock: { gap: 16 },
    header: { flexDirection: "row", alignItems: "flex-start", gap: 16 },
    headerText: { flex: 1, gap: 4, paddingTop: 4 },
    title: {
      ...titleFont,
      fontSize: 24,
      lineHeight: 29,
      color: colors.ink,
    },
    subtitle: { fontSize: 16, lineHeight: 24, color: colors.inkMuted },
    authors: { fontSize: 16, lineHeight: 22, color: colors.ink },
    // Each name's height is its touch area, so that lines do not overlap; the
    // margin keeps one line in place, and the row wins over the series
    // line's hit slop.
    narrators: {
      flexDirection: "row",
      flexWrap: "wrap",
      columnGap: 4,
      marginVertical: -4,
      zIndex: 1,
    },
    narrator: { paddingVertical: 4 },
    series: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    seriesName: { fontWeight: "500", color: colors.accent },
    factsLine: { flexDirection: "row", flexWrap: "wrap", columnGap: 4 },
    fact: { flexDirection: "row", alignItems: "center", gap: 4 },
    facts: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    pressed: { opacity: 0.5 },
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
    hint: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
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
