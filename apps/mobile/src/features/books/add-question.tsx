import { isbnMatchOf, matchesToChoose } from "@hootshelf/core";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { getBook } from "../../data/library.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { formatPath } from "../locations/path.ts";
import { titleFont } from "../shell/title-font.ts";
import type { BookMatch } from "./add-book-flow.ts";
import { BookCover } from "./book-cover.tsx";
import { StatusLine } from "./status-line.tsx";

/**
 * A book the system already has, from the phone's local copy; used by the
 * offline scanner when the server cannot be reached.
 */
export function KnownBook({
  bookId,
  title,
  children,
}: {
  bookId: string;
  title?: string;
  children?: ReactNode;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("books");
  const format = useFormat();
  const book = useLocalData((db) => getBook(db, bookId));

  return (
    <View style={styles.known}>
      {title && (
        <Text style={styles.heading} accessibilityRole="header">
          {title}
        </Text>
      )}
      {book && (
        <View style={styles.card}>
          <BookCover
            id={book.id}
            title={book.title}
            authors={book.authors}
            thumbnailUrl={book.thumbnailUrl}
            size="small"
            width={56}
          />
          <View style={styles.cardText}>
            <Text style={styles.title}>{book.title}</Text>
            {book.authors.length > 0 && (
              <Text style={styles.authors}>{book.authors.join(", ")}</Text>
            )}
            {book.copies.length === 0 ? (
              <Text style={styles.copy}>{t("duplicate.noCopies")}</Text>
            ) : (
              <View style={styles.copies}>
                {book.copies.map((copy) =>
                  copy.loan ? (
                    <StatusLine
                      key={copy.id}
                      icon="lent"
                      label={t("copies.lentTo", {
                        name: copy.loan.contactName,
                        date: format.day(copy.loan.startedOn),
                      })}
                      style={styles.copy}
                    >
                      {t("copies.since", {
                        name: copy.loan.contactName,
                        date: format.day(copy.loan.startedOn),
                      })}
                    </StatusLine>
                  ) : copy.location ? (
                    <StatusLine
                      key={copy.id}
                      icon="location"
                      style={styles.copy}
                    >
                      {formatPath(copy.location.path)}
                    </StatusLine>
                  ) : (
                    <Text key={copy.id} style={styles.copy}>
                      {t("copies.noLocation")}
                    </Text>
                  ),
                )}
              </View>
            )}
          </View>
        </View>
      )}
      {children}
    </View>
  );
}

/** A matched book from `matches`, with what the household has of it. */
export function MatchCard({ match }: { match: BookMatch }) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["books", "reading"]);
  const format = useFormat();
  const { book, copies, files, borrowed, reading } = match;
  const fileLabels = files.map((file) =>
    file.format === "audio"
      ? t("books:audiobook.title")
      : file.format.toUpperCase(),
  );
  const hasNothingOwned =
    copies.length === 0 && files.length === 0 && !borrowed;

  return (
    <View style={styles.card}>
      <BookCover
        id={book.id}
        title={book.title}
        authors={book.authors}
        thumbnailUrl={book.thumbnailUrl}
        size="small"
        width={56}
      />
      <View style={styles.cardText}>
        <Text style={styles.title}>{book.title}</Text>
        {book.authors.length > 0 && (
          <Text style={styles.authors}>{book.authors.join(", ")}</Text>
        )}
        {hasNothingOwned && (
          <Text style={styles.copy}>{t("books:duplicate.noCopies")}</Text>
        )}
        {copies.length > 0 && (
          <View style={styles.copies}>
            {copies.map((copy) =>
              copy.loan ? (
                <StatusLine
                  key={copy.id}
                  icon="lent"
                  label={t("books:copies.lentTo", {
                    name: copy.loan.contactName,
                    date: format.day(copy.loan.startedOn),
                  })}
                  style={styles.copy}
                >
                  {t("books:copies.since", {
                    name: copy.loan.contactName,
                    date: format.day(copy.loan.startedOn),
                  })}
                </StatusLine>
              ) : copy.location ? (
                <StatusLine key={copy.id} icon="location" style={styles.copy}>
                  {formatPath(copy.location.path)}
                </StatusLine>
              ) : (
                <Text key={copy.id} style={styles.copy}>
                  {t("books:copies.noLocation")}
                </Text>
              ),
            )}
          </View>
        )}
        {fileLabels.length > 0 && (
          <Text style={styles.copy}>{fileLabels.join(" · ")}</Text>
        )}
        {borrowed && (
          <Text style={styles.copy}>
            {t("books:duplicate.borrowedFrom", {
              name: borrowed.contactName,
              date: format.day(borrowed.startedOn),
            })}
          </Text>
        )}
        {reading && (
          <Text style={styles.copy}>
            {t("books:duplicate.reading", {
              status: t(`reading:statuses.${reading.status}`),
            })}
          </Text>
        )}
      </View>
    </View>
  );
}

/**
 * Shown when a lookup or upload matches books in the library: either an exact
 * ISBN match (can only add to it) or title-and-author matches (choose between
 * adding to one of them and keeping a separate book).
 */
export function MatchesChoice({
  matches,
  selectedId,
  onSelect,
  hasIsbn,
}: {
  matches: BookMatch[];
  /** The match chosen to add to, or null to create a separate book. */
  selectedId: string | null;
  onSelect: (bookId: string | null) => void;
  hasIsbn: boolean;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("books");
  const isbnMatch = isbnMatchOf(matches);
  if (isbnMatch) {
    const owned = isbnMatch.copies.length > 0 || isbnMatch.files.length > 0;
    return (
      <View style={styles.known}>
        <Text style={styles.heading} accessibilityRole="header">
          {owned ? t("duplicate.title") : t("duplicate.knownTitle")}
        </Text>
        <MatchCard match={isbnMatch} />
      </View>
    );
  }

  const choices = matchesToChoose(matches);
  if (choices.length === 0) return null;

  return (
    <View style={styles.known}>
      <Text style={styles.heading} accessibilityRole="header">
        {t("same.title")}
      </Text>
      <Text style={styles.text}>
        {hasIsbn ? t("same.text") : t("same.textNoIsbn")}
      </Text>
      <View style={styles.options}>
        {choices.map((match) => (
          <View key={match.book.id} style={styles.optionBlock}>
            <ChoiceOption
              label={
                choices.length > 1
                  ? `${t("same.attach")}: ${match.book.title}`
                  : t("same.attach")
              }
              selected={selectedId === match.book.id}
              onPress={() => onSelect(match.book.id)}
            />
            <MatchCard match={match} />
          </View>
        ))}
        <ChoiceOption
          label={t("same.separate")}
          selected={selectedId === null}
          onPress={() => onSelect(null)}
        />
      </View>
    </View>
  );
}

function ChoiceOption({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const styles = useThemed(themedStyles);
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={styles.radioRow}
    >
      <View style={[styles.radio, selected && styles.radioSelected]}>
        {selected && <View style={styles.radioDot} />}
      </View>
      <Text style={styles.radioLabel}>{label}</Text>
    </Pressable>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    known: { gap: 12 },
    heading: {
      fontSize: 16,
      lineHeight: 22,
      fontWeight: "600",
      color: colors.ink,
    },
    card: {
      flexDirection: "row",
      gap: 14,
      padding: 16,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.ground,
    },
    cardText: { flex: 1, gap: 2 },
    title: {
      ...titleFont,
      fontSize: 18,
      lineHeight: 24,
      color: colors.ink,
    },
    authors: { fontSize: 14, lineHeight: 20, color: colors.ink },
    copies: { marginTop: 4 },
    copy: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
    text: { fontSize: 14, lineHeight: 20, color: colors.ink },
    options: { gap: 12 },
    optionBlock: { gap: 8 },
    radioRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      minHeight: 32,
    },
    radio: {
      width: 20,
      height: 20,
      borderRadius: 10,
      borderWidth: 2,
      borderColor: colors.inkMuted,
      alignItems: "center",
      justifyContent: "center",
    },
    radioSelected: { borderColor: colors.accent },
    radioDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor: colors.accent,
    },
    radioLabel: {
      flex: 1,
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
  }),
);
