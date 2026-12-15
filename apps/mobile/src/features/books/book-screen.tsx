import type { resources } from "@hootshelf/locales";
import { useMutation } from "@tanstack/react-query";
import { router, useLocalSearchParams, usePathname } from "expo-router";
import { Fragment } from "react";
import { Trans, useTranslation } from "react-i18next";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { headerActions, missingItems } from "../../data/book-actions.ts";
import { type BookDetail, getBook } from "../../data/library.ts";
import { listLoans } from "../../data/loans.ts";
import { positionToOpen } from "../../data/positions.ts";
import { removeBooks } from "../../data/queue.ts";
import { useFormat } from "../../format.ts";
import { colors, fonts } from "../../theme.ts";
import { useLocalData } from "../../use-local-data.ts";
import { Audiobook } from "../audiobooks/audiobook-section.tsx";
import { RowButton, TextButton } from "../connect/form-controls.tsx";
import { OpenButtons, useFileDownload } from "../downloads/open-buttons.tsx";
import { useGenreName } from "../genres/genre-name.ts";
import { showSeriesInLibrary } from "../library/library-query.ts";
import { formatPath } from "../locations/path.ts";
import { useMiniPlayerInset } from "../player/mini-player.tsx";
import { useIsListening, useOpenAudiobook } from "../player/open-audiobook.ts";
import { readerDevice, useOpenFile } from "../reader/open-file.ts";
import { HouseholdReading, YourReading } from "../reading/book-reading.tsx";
import { callServer, errorCode, useErrorMessage } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { useSession } from "../session/session.ts";
import { readableColumn, twoColumnMinWidth } from "../shell/layout.ts";
import { usePaneWidth } from "../shell/pane-width.tsx";
import { Toolbar } from "../shell/toolbar";
import { refresh, useServerReachable } from "../sync/refresh.ts";
import { saveChange } from "../sync/save-change.ts";
import { useWaitingIds, WaitingMark } from "../sync/waiting-mark.tsx";
import { BookCover } from "./book-cover.tsx";
import { Ebooks, type EbookUpload, useEbookUpload } from "./ebook-section.tsx";
import { useReadUnderway } from "./read-underway.ts";
import { Rows, Section } from "./section.tsx";

type Copy = BookDetail["copies"][number];
type BookFile = BookDetail["files"][number];
type Source = keyof typeof resources.en.books.sources;

/**
 * A book of the Library, read from the phone's copy, in the order of the
 * web's book page at phone width: what you can do with it under its title,
 * then your and the household's reading, then its copies and files. Reading
 * status and progress, lending, returning and removing the book from the
 * library work offline; editing, covers,
 * copies, e-book files, the start date and clearing the status need the
 * server.
 */
export function BookScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <BookPage id={id} onLeave={() => router.back()} />;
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
  const { t } = useTranslation("books");
  const twoColumns = usePaneWidth() >= twoColumnMinWidth;
  const userId = useSession().user?.id ?? "";
  const book = useLocalData((db) => getBook(db, id, userId));
  const miniInset = useMiniPlayerInset();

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

  const header = <BookHeader book={book} />;
  const yourReading = <YourReading book={book} onLeave={onLeave} />;
  const household = <HouseholdReading book={book} />;
  const contents = <BookContents book={book} onLeave={onLeave} />;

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

/** What the book page's top bar does, wherever its buttons are. */
function useBookActions(book: BookDetail) {
  const { t } = useTranslation(["books", "common"]);
  const pathname = usePathname();
  const reachable = useServerReachable();
  const errorMessage = useErrorMessage();
  const update = useMutation({
    mutationFn: async () => {
      await callServer((api) =>
        api.books[":id"].lookup.$post({ param: { id: book.id } }),
      );
      await refresh();
    },
    onError: (error) => {
      const code = errorCode(error);
      Alert.alert(
        code === "metadata_not_found"
          ? t("update.notFound")
          : code === "metadata_unavailable"
            ? t("lookup.unavailable")
            : errorMessage(error),
      );
    },
  });
  // It replaces what people may have corrected by hand.
  const confirmUpdate = () =>
    Alert.alert(t("update.title"), t("update.text"), [
      { text: t("common:form.cancel"), style: "cancel" },
      { text: t("update.submit"), onPress: () => update.mutate() },
    ]);

  const edit = () =>
    router.push({
      pathname: "/edit-book",
      params: { bookId: book.id, from: pathname },
    });

  return {
    canUpdate: book.isbns.length > 0,
    updateDisabled: !reachable || update.isPending,
    confirmUpdate,
    editDisabled: !reachable,
    edit,
  };
}

/** "Update from the catalogue" and "Edit" in the navigation bar, as the web's top bar at phone width. */
function BookToolbar({ book }: { book: BookDetail }) {
  const { t } = useTranslation("books");
  const actions = useBookActions(book);

  return (
    <Toolbar placement="right">
      <Toolbar.Button
        icon="arrow.clockwise"
        accessibilityLabel={t("update.action")}
        hidden={!actions.canUpdate}
        disabled={actions.updateDisabled}
        onPress={actions.confirmUpdate}
      />
      <Toolbar.Button disabled={actions.editDisabled} onPress={actions.edit}>
        {t("page.edit")}
      </Toolbar.Button>
    </Toolbar>
  );
}

/** The same two buttons in a pane, which has no navigation bar of its own. */
function PaneButtons({ book }: { book: BookDetail }) {
  const { t } = useTranslation("books");
  const actions = useBookActions(book);

  return (
    <View style={styles.paneButtons}>
      {actions.canUpdate && (
        <TextButton
          label={t("update.action")}
          disabled={actions.updateDisabled}
          onPress={actions.confirmUpdate}
        />
      )}
      <TextButton
        label={t("page.edit")}
        disabled={actions.editDisabled}
        onPress={actions.edit}
      />
    </View>
  );
}

function BookHeader({ book }: { book: BookDetail }) {
  const { t } = useTranslation("books");
  const format = useFormat();
  const reachable = useServerReachable();
  const facts = [
    book.publishedYear,
    book.pageCount && t("page.pages", { count: book.pageCount }),
    book.duration && t("page.length", { length: format.length(book.duration) }),
    book.language && format.language(book.language),
  ].filter(Boolean);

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
            <Text style={styles.facts}>{facts.join(" · ")}</Text>
          )}
        </View>
      </View>
      <MainActions book={book} />
      {book.description && (
        <Text style={styles.description}>{book.description}</Text>
      )}
    </View>
  );
}

/**
 * "Book 2 of Harry Potter", as the web's, which opens the Library with that
 * series's books by number. The whole line is the target, reaching beyond
 * it, as the name alone would be too small to tap.
 */
function SeriesLine({ series }: { series: NonNullable<BookDetail["series"]> }) {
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

/**
 * "Listen" (or "Continue listening") and "Read" under the title, so that a
 * book's main action shows when its page opens; before the description, which
 * may be long. A shortcut to the file rows, which keep their own buttons; the
 * header's hint says when the server is out of reach.
 */
function MainActions({ book }: { book: BookDetail }) {
  const { t } = useTranslation(["audiobooks", "reader", "downloads"]);
  const reachable = useServerReachable();
  const openAudiobook = useOpenAudiobook();
  const openFile = useOpenFile();
  const { listen, read } = headerActions(book.files, readerDevice);
  const listenDownload = useFileDownload(listen?.id ?? "", reachable);
  const listening = useIsListening(listen?.id ?? "");
  const readDownload = useFileDownload(read?.id ?? "", reachable);
  const resume = useLocalData((db) =>
    listen ? positionToOpen(db, listen.id) !== null : false,
  );
  const readUnderway = useReadUnderway(book.id, read?.id ?? "");
  if (!listen && !read) return null;

  const target = (file: BookFile) => ({
    fileId: file.id,
    bookId: book.id,
    format: file.format,
    size: file.size,
  });
  const progress = [listenDownload.progress, readDownload.progress].find(
    (value) => value !== null,
  );

  return (
    <View style={styles.mainActions}>
      <View style={styles.mainButtons}>
        {listen && (
          <OpenButtons
            fileId={listen.id}
            download={listenDownload}
            open={{
              label: listening
                ? t("audiobooks:player.pause")
                : resume
                  ? t("continue")
                  : t("listen"),
              onPress: () => openAudiobook(target(listen)),
            }}
          />
        )}
        {read && (
          <OpenButtons
            fileId={read.id}
            download={readDownload}
            open={{
              label: readUnderway ? t("reader:continue") : t("reader:read"),
              accessibilityLabel: t("reader:readLabel", {
                format: read.format.toUpperCase(),
              }),
              primary: !listen,
              onPress: () => openFile(target(read)),
            }}
          />
        )}
      </View>
      {progress !== undefined && (
        <Text style={styles.progress} accessibilityLiveRegion="polite">
          {t("downloads:progress", { percent: Math.round(progress * 100) })}
        </Text>
      )}
    </View>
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
      {lookUp.error && (
        <Text style={styles.lookUpStatus} accessibilityLiveRegion="polite">
          {code === "cover_not_found"
            ? t("page.coverNotFound")
            : code === "metadata_unavailable"
              ? t("lookup.unavailable")
              : errorMessage(lookUp.error)}
        </Text>
      )}
    </>
  );
}

/**
 * The copies and files the book has, each in its section, one line offering
 * what it has not, and its details; as the web's.
 */
function BookContents({
  book,
  onLeave,
}: {
  book: BookDetail;
  onLeave: () => void;
}) {
  const ebookUpload = useEbookUpload(book);
  return (
    <>
      <Copies book={book} onLeave={onLeave} />
      <Ebooks book={book} upload={ebookUpload} onLeave={onLeave} />
      <Audiobook book={book} onLeave={onLeave} />
      <MissingLine book={book} ebookUpload={ebookUpload} />
      <Details book={book} />
      <RemoveBook book={book} onLeave={onLeave} />
    </>
  );
}

/** "Add a copy · Upload an e-book", for the sections the book has nothing in. */
function MissingLine({
  book,
  ebookUpload,
}: {
  book: BookDetail;
  ebookUpload: EbookUpload;
}) {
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
      <TextButton
        label={
          ebookUpload.pending ? t("ebook.uploading") : t("ebook.uploadFirst")
        }
        disabled={!reachable || ebookUpload.pending}
        onPress={ebookUpload.choose}
      />
    ),
  };

  return (
    <View style={styles.missing}>
      <View style={styles.missingLine}>
        {items.map((item, index) => (
          <Fragment key={item}>
            {index > 0 && (
              <Text
                style={styles.missingDot}
                accessibilityElementsHidden
                importantForAccessibility="no"
              >
                ·
              </Text>
            )}
            {buttons[item]}
          </Fragment>
        ))}
      </View>
      {items.includes("ebook") && ebookUpload.error}
      {!reachable && <NeedsServerHint />}
    </View>
  );
}

/** The book's copies; nothing when it has none, which the line of what is missing offers instead. */
function Copies({ book, onLeave }: { book: BookDetail; onLeave: () => void }) {
  const { t } = useTranslation("books");
  const reachable = useServerReachable();
  if (book.copies.length === 0) return null;
  return (
    <Section
      title={t("copies.title")}
      aside={
        <TextButton
          label={t("copies.add")}
          disabled={!reachable}
          onPress={() =>
            router.push({ pathname: "/add-copy", params: { bookId: book.id } })
          }
        />
      }
    >
      <Rows>
        {book.copies.map((copy, index) => (
          <CopyRow
            key={copy.id}
            book={book}
            copy={copy}
            first={index === 0}
            reachable={reachable}
            onLeave={onLeave}
          />
        ))}
      </Rows>
      {!reachable && <NeedsServerHint />}
    </Section>
  );
}

function CopyRow({
  book,
  copy,
  first,
  reachable,
  onLeave,
}: {
  book: BookDetail;
  copy: Copy;
  first: boolean;
  reachable: boolean;
  onLeave: () => void;
}) {
  const { t } = useTranslation(["books", "loans", "common"]);
  const format = useFormat();
  const errorMessage = useErrorMessage();
  const waiting = useWaitingIds();
  const lentLoan = useLocalData(
    (db) => listLoans(db, "lent", { copyId: copy.id }).items[0],
  );
  const returned = useLocalData(
    (db) => listLoans(db, "returned", { copyId: copy.id }).items,
  );
  const pending = [lentLoan, ...returned].some(
    (loan) => loan && waiting.loans.has(loan.id),
  );
  const remove = useMutation({
    mutationFn: () =>
      callServer((api) =>
        api.books[":id"].copies[":copyId"].$delete({
          param: { id: book.id, copyId: copy.id },
        }),
      ),
    onSuccess: ({ bookKept }) => {
      if (!bookKept) onLeave();
      refresh();
    },
    onError: (error) => {
      // Lent out on another device since the last refresh, which shows it.
      if (errorCode(error) === "copy_lent") {
        refresh();
        Alert.alert(t("copies.removeLent"));
      } else {
        Alert.alert(errorMessage(error));
      }
    },
  });
  const confirmRemove = () =>
    Alert.alert(
      t("copies.removeTitle"),
      book.copies.length === 1 && book.files.length === 0
        ? t("copies.removeLast")
        : t("copies.removeOne"),
      [
        { text: t("common:form.cancel"), style: "cancel" },
        {
          text: t("copies.removeSubmit"),
          style: "destructive",
          onPress: () => remove.mutate(),
        },
      ],
    );

  return (
    <View style={[styles.row, !first && styles.rowLine]}>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle}>
          {copy.format ? t(`copies.formats.${copy.format}`) : t("copies.copy")}
        </Text>
        {copy.loan ? (
          <Text style={styles.lent}>
            {t("copies.lentTo", {
              name: copy.loan.contactName,
              date: format.day(copy.loan.startedOn),
            })}
          </Text>
        ) : (
          <Text style={styles.rowDetail}>
            {copy.location
              ? formatPath(copy.location.path)
              : t("copies.noLocation")}
          </Text>
        )}
        {pending && <WaitingMark />}
      </View>
      <View style={styles.actions}>
        {lentLoan ? (
          <RowButton
            label={t("loans:returnedShort")}
            accessibilityLabel={t("loans:markReturned")}
            onPress={() =>
              router.push({
                pathname: "/return",
                params: { loanId: lentLoan.id },
              })
            }
          />
        ) : (
          <RowButton
            label={t("loans:lend.submit")}
            onPress={() =>
              router.push({
                pathname: "/lend",
                params: { bookId: book.id, copyId: copy.id },
              })
            }
          />
        )}
        {!copy.loan && (
          <>
            <RowButton
              label={t("copies.move")}
              disabled={!reachable}
              onPress={() =>
                router.push({
                  pathname: "/move-copy",
                  params: { bookId: book.id, copyId: copy.id },
                })
              }
            />
            <RowButton
              label={t("copies.remove")}
              disabled={!reachable || remove.isPending}
              onPress={confirmRemove}
            />
          </>
        )}
      </View>
    </View>
  );
}

function Details({ book }: { book: BookDetail }) {
  const { t } = useTranslation(["books", "genres"]);
  const format = useFormat();
  const genreName = useGenreName();
  const rows = [
    [t("genres:genre"), book.genre ? genreName(book.genre) : t("genres:none")],
    [
      t("details.isbn"),
      book.isbns.length > 0 ? book.isbns.join(" · ") : t("details.none"),
    ],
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
        ? format.list(
            book.sources.map((source) => t(`sources.${source as Source}`)),
          )
        : t("details.manual"),
    ],
  ];

  return (
    <Section title={t("details.title")}>
      <View style={styles.details}>
        {rows.map(([label, value]) => (
          <View key={label} style={styles.detail}>
            <Text style={styles.detailLabel}>{label}</Text>
            <Text style={styles.detailValue}>{value}</Text>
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
      removeBooks(db, actor, { bookIds: [book.id] }),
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

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 32, gap: 24 },
  singleColumn: { ...readableColumn, gap: 24 },
  columns: { flexDirection: "row", alignItems: "flex-start", gap: 32 },
  column: { flex: 1, gap: 24 },
  remove: { alignItems: "flex-start" },
  paneButtons: {
    flexDirection: "row",
    justifyContent: "flex-end",
    columnGap: 16,
  },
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
  facts: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
  mainActions: { gap: 6 },
  mainButtons: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  progress: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  missing: { gap: 8 },
  missingLine: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: 8,
  },
  missingDot: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
  description: {
    fontSize: 15,
    lineHeight: 24,
    color: colors.ink,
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
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: 16,
    rowGap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  rowLine: { borderTopWidth: 1, borderTopColor: colors.border },
  // As wide as the web's, so the buttons go below where they do not fit beside.
  rowText: { flexGrow: 1, flexBasis: 220, minWidth: 220, gap: 2 },
  rowTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "600",
    color: colors.ink,
  },
  rowDetail: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  lent: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500",
    color: colors.lent,
  },
  actions: { flexDirection: "row", gap: 8 },
  details: { gap: 8 },
  detail: { flexDirection: "row", gap: 16 },
  detailLabel: {
    width: 110,
    fontSize: 14,
    lineHeight: 20,
    color: colors.inkMuted,
  },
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
});
