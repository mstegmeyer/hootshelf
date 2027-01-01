import { useTranslation } from "react-i18next";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import type { BookDetail } from "../../data/library.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useGenreName } from "../genres/genre-name.ts";
import { largeTextScale } from "../shell/layout.ts";
import { isbnText, shownRows } from "./book-details.ts";
import { Section } from "./section.tsx";
import { sourceNames } from "./source-names.ts";

export function Details({ book }: { book: BookDetail }) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["books", "genres"]);
  const format = useFormat();
  const genreName = useGenreName();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale > largeTextScale;
  const rows = shownRows([
    [t("form.year"), book.publishedYear ? String(book.publishedYear) : null],
    [t("form.pages"), book.pageCount ? format.number(book.pageCount) : null],
    [t("form.length"), book.duration ? format.length(book.duration) : null],
    [
      t("form.language"),
      (book.language && format.language(book.language)) || null,
    ],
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

const themedStyles = themed((colors) =>
  StyleSheet.create({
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
  }),
);
