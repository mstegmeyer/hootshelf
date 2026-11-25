import type { resources } from "@hootshelf/locales";
import { router, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { type BookDetail, getBook } from "../../data/library.ts";
import { listLoans } from "../../data/loans.ts";
import { useFormat } from "../../format.ts";
import { colors, fonts } from "../../theme.ts";
import { useLocalData } from "../../use-local-data.ts";
import { RowButton } from "../connect/form-controls.tsx";
import { useGenreName } from "../genres/genre-name.ts";
import { formatPath } from "../locations/path.ts";
import { HouseholdReading, YourReading } from "../reading/book-reading.tsx";
import { useWaitingIds, WaitingMark } from "../sync/waiting-mark.tsx";
import { BookCover } from "./book-cover.tsx";
import { NoneBox, Rows, Section } from "./section.tsx";

type Copy = BookDetail["copies"][number];
type BookFile = BookDetail["files"][number];
type Source = keyof typeof resources.en.books.sources;

/**
 * A book of the Library, read from the phone's copy, in the order of the
 * web's book page at phone width. Only the changes that work offline are
 * offered: reading status and progress, lending and returning.
 */
export function BookScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation("books");
  const book = useLocalData((db) => getBook(db, id));

  if (!book) {
    return (
      <View style={styles.notFound}>
        <Text style={styles.muted}>{t("page.notFound")}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.back()}
          style={styles.link}
        >
          <Text style={styles.linkText}>{t("page.backToLibrary")}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.content}
    >
      <BookHeader book={book} />
      <YourReading book={book} />
      <Copies book={book} />
      <Ebooks book={book} />
      <Details book={book} />
      <HouseholdReading book={book} />
    </ScrollView>
  );
}

function BookHeader({ book }: { book: BookDetail }) {
  const { t } = useTranslation("books");
  const format = useFormat();
  const facts = [
    book.publishedYear,
    book.pageCount && t("page.pages", { count: book.pageCount }),
    book.language && format.language(book.language),
  ].filter(Boolean);

  return (
    <View style={styles.headerBlock}>
      <View style={styles.header}>
        <BookCover
          id={book.id}
          title={book.title}
          authors={book.authors}
          thumbnailUrl={book.thumbnailUrl}
          coverUrl={book.coverUrl}
          size="page"
          width={108}
        />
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

function Copies({ book }: { book: BookDetail }) {
  const { t } = useTranslation("books");
  return (
    <Section title={t("copies.title")}>
      {book.copies.length === 0 ? (
        <NoneBox text={t("copies.none")} />
      ) : (
        <Rows>
          {book.copies.map((copy, index) => (
            <CopyRow
              key={copy.id}
              bookId={book.id}
              copy={copy}
              first={index === 0}
            />
          ))}
        </Rows>
      )}
    </Section>
  );
}

function CopyRow({
  bookId,
  copy,
  first,
}: {
  bookId: string;
  copy: Copy;
  first: boolean;
}) {
  const { t } = useTranslation(["books", "loans"]);
  const format = useFormat();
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
              params: { bookId, copyId: copy.id },
            })
          }
        />
      )}
    </View>
  );
}

function Ebooks({ book }: { book: BookDetail }) {
  const { t } = useTranslation("books");
  return (
    <Section title={t("ebook.title")}>
      {book.files.length === 0 ? (
        <NoneBox text={t("ebook.none")} />
      ) : (
        <Rows>
          {book.files.map((file, index) => (
            <FileRow key={file.id} file={file} first={index === 0} />
          ))}
        </Rows>
      )}
    </Section>
  );
}

function FileRow({ file, first }: { file: BookFile; first: boolean }) {
  const { t } = useTranslation("books");
  const format = useFormat();
  return (
    <View style={[styles.row, !first && styles.rowLine]}>
      <View style={styles.phone}>
        <View style={styles.phoneButton} />
      </View>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle}>
          {t("ebook.file", {
            format: file.format.toUpperCase(),
            size: format.fileSize(file.size),
          })}
        </Text>
        <Text style={styles.rowDetail}>{file.path}</Text>
        {file.isProtected && (
          <Text style={styles.rowDetail}>{t("ebook.protected")}</Text>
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
  headerBlock: { gap: 16 },
  header: { flexDirection: "row", alignItems: "flex-start", gap: 16 },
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
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  rowLine: { borderTopWidth: 1, borderTopColor: colors.border },
  rowText: { flex: 1, gap: 2 },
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
  // The outline of a phone, as the web's e-book icon.
  phone: {
    width: 14,
    height: 20,
    marginHorizontal: 4,
    borderWidth: 1.75,
    borderRadius: 3,
    borderColor: colors.inkMuted,
    alignItems: "center",
    justifyContent: "flex-end",
    paddingBottom: 2,
  },
  phoneButton: {
    width: 2,
    height: 2,
    borderRadius: 1,
    backgroundColor: colors.inkMuted,
  },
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
