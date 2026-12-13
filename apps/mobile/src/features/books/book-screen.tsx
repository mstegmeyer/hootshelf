import type { resources } from "@hootshelf/locales";
import { useMutation } from "@tanstack/react-query";
import { router, useLocalSearchParams, usePathname } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { type BookDetail, getBook } from "../../data/library.ts";
import { listLoans } from "../../data/loans.ts";
import { useFormat } from "../../format.ts";
import { colors, fonts } from "../../theme.ts";
import { useLocalData } from "../../use-local-data.ts";
import { Audiobook } from "../audiobooks/audiobook-section.tsx";
import { RowButton, TextButton } from "../connect/form-controls.tsx";
import { useGenreName } from "../genres/genre-name.ts";
import { formatPath } from "../locations/path.ts";
import { useMiniPlayerInset } from "../player/mini-player.tsx";
import { HouseholdReading, YourReading } from "../reading/book-reading.tsx";
import { callServer, errorCode, useErrorMessage } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { readableColumn, twoColumnMinWidth } from "../shell/layout.ts";
import { usePaneWidth } from "../shell/pane-width.tsx";
import { Toolbar } from "../shell/toolbar";
import { refresh, useServerReachable } from "../sync/refresh.ts";
import { useWaitingIds, WaitingMark } from "../sync/waiting-mark.tsx";
import { BookCover } from "./book-cover.tsx";
import { Ebooks } from "./ebook-section.tsx";
import { NoneBox, Rows, Section } from "./section.tsx";

type Copy = BookDetail["copies"][number];
type Source = keyof typeof resources.en.books.sources;

/**
 * A book of the Library, read from the phone's copy, in the order of the
 * web's book page at phone width. Reading status and progress, lending and
 * returning work offline; editing, covers, copies, e-book files, the start
 * date and clearing the status need the server.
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
  const book = useLocalData((db) => getBook(db, id));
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
  const copies = <Copies book={book} onLeave={onLeave} />;
  const ebooks = <Ebooks book={book} onLeave={onLeave} />;
  const audiobook = <Audiobook book={book} onLeave={onLeave} />;
  const details = <Details book={book} />;
  const household = <HouseholdReading book={book} />;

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
            <View style={styles.column}>
              {copies}
              {ebooks}
              {audiobook}
              {details}
            </View>
          </View>
        ) : (
          <View style={styles.singleColumn}>
            {header}
            {yourReading}
            {copies}
            {ebooks}
            {audiobook}
            {details}
            {household}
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
          {facts.length > 0 && (
            <Text style={styles.facts}>{facts.join(" · ")}</Text>
          )}
        </View>
      </View>
      {book.description && (
        <Text style={styles.description}>{book.description}</Text>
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

function Copies({ book, onLeave }: { book: BookDetail; onLeave: () => void }) {
  const { t } = useTranslation("books");
  const reachable = useServerReachable();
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
      {book.copies.length === 0 ? (
        <NoneBox text={t("copies.none")} />
      ) : (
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
      )}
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
      book.metadataSource
        ? format.list(
            book.metadataSource
              .split(",")
              .map((source) => t(`sources.${source as Source}`)),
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

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 32, gap: 24 },
  singleColumn: { ...readableColumn, gap: 24 },
  columns: { flexDirection: "row", alignItems: "flex-start", gap: 32 },
  column: { flex: 1, gap: 24 },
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
  facts: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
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
