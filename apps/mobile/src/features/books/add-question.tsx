import { formatPath } from "@hootshelf/core";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { getBook } from "../../data/library.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useCard } from "../shell/card.ts";
import { titleFont } from "../shell/title-font.ts";
import { BookCover } from "./book-cover.tsx";
import { StatusLine } from "./status-line.tsx";

/**
 * A book the system already has, from the phone's local copy; used by the
 * offline scanner when the server cannot be reached.
 */
export function KnownBook({
  bookId,
  title,
}: {
  bookId: string;
  title?: string;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("books");
  const format = useFormat();
  const card = useCard();
  const book = useLocalData((db) => getBook(db, bookId));

  return (
    <View style={styles.known}>
      {title && (
        <Text style={styles.heading} accessibilityRole="header">
          {title}
        </Text>
      )}
      {book && (
        <View style={[styles.card, card]}>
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
    </View>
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
  }),
);
