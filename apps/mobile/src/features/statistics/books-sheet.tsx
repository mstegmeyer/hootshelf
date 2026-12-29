import { type ReadFormat, toIsoDate } from "@hootshelf/core";
import { router, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { LocalDb } from "../../data/schema.ts";
import {
  finishedIn,
  finishedUndated,
  readInMonth,
} from "../../data/statistics.ts";
import { useFormat } from "../../format.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { BookCover } from "../books/book-cover.tsx";
import { FormatSymbol } from "../books/format-symbol.tsx";
import { openBook } from "../shell/chosen-book.ts";
import { readableColumn } from "../shell/layout.ts";
import { useSheetSides } from "../shell/side-space.tsx";
import { titleFont } from "../shell/title-font.ts";
import { useSyncState } from "../sync/refresh.ts";

/** The bar whose books the sheet shows; a `month` is 1 to 12. */
export type Bar =
  | { kind: "finished"; year: number; month?: number }
  | { kind: "genre"; year: number; genreId: string; genre: string }
  | {
      kind: "format";
      year: number;
      format: ReadFormat | "none";
      name: string;
    }
  | { kind: "undated" }
  | { kind: "pages" | "time"; year: number; month: number };

/** Opens the books behind a bar, of one user or of the household. */
export function showBooks(userId: string | undefined, bar: Bar) {
  router.push({
    pathname: "/statistics-books",
    params: { bar: JSON.stringify(bar), ...(userId ? { userId } : {}) },
  });
}

type Row = {
  readingId?: string;
  user: { id: string; name: string };
  book: {
    id: string;
    title: string;
    authors: string[];
    thumbnailUrl: string | null;
  };
  format: ReadFormat | null;
  amount?: number;
};

function booksBehind(
  db: LocalDb,
  userId: string | undefined,
  bar: Bar,
): Row[] | undefined {
  switch (bar.kind) {
    case "finished":
    case "genre":
    case "format":
      return finishedIn(db, { userId, ...bar })?.items;
    case "undated":
      return finishedUndated(db, userId)?.items;
    case "pages":
    case "time":
      return readInMonth(db, { userId, ...bar, unit: bar.kind })?.items;
  }
}

/**
 * The books behind one bar of a chart: of one user, or of the household when
 * `userId` is missing, where each row names its reader.
 */
export function StatisticsBooksSheet() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["statistics", "library"]);
  const colors = useColors();
  const { readFormat } = useSyncState();
  const format = useFormat();
  const insets = useSafeAreaInsets();
  const sides = useSheetSides();
  const params = useLocalSearchParams<{ userId?: string; bar: string }>();
  const userId = params.userId || undefined;
  const bar: Bar = JSON.parse(params.bar);
  const items = useLocalData((db) => booksBehind(db, userId, bar));
  if (!items) return null;

  const monthName = (year: number, month: number) =>
    format.monthYear(toIsoDate(new Date(year, month - 1)));
  const heading = () => {
    switch (bar.kind) {
      case "finished":
        return bar.month === undefined
          ? t("finished.inYear", { year: bar.year })
          : t("finished.title", { month: monthName(bar.year, bar.month) });
      case "genre":
        return t("finished.inGenre", { genre: bar.genre, year: bar.year });
      case "format":
        return t("finished.inFormat", { format: bar.name, year: bar.year });
      case "undated":
        return t("finished.undated");
      case "pages":
        return t("read.pagesTitle", { month: monthName(bar.year, bar.month) });
      case "time":
        return t("read.timeTitle", { month: monthName(bar.year, bar.month) });
    }
  };
  const amountOf = ({ amount }: Row) =>
    amount === undefined
      ? undefined
      : bar.kind === "time"
        ? format.length(amount)
        : t("read.pages", { count: amount, value: format.number(amount) });
  // Behind "By format" the heading says it, and an older server knows none.
  const showsFormat = readFormat && bar.kind !== "format";

  return (
    <View collapsable={false} style={[styles.sheet, sides]}>
      <View style={styles.header}>
        <Text style={styles.heading} accessibilityRole="header">
          {heading()}
        </Text>
      </View>
      {items.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>{t("finished.empty")}</Text>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) =>
            item.readingId ?? `${item.user.id} ${item.book.id}`
          }
          contentContainerStyle={[
            styles.list,
            { paddingBottom: insets.bottom + 16 },
          ]}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          renderItem={({ item }) => {
            const authors = item.book.authors.join(", ");
            const reader =
              userId === undefined
                ? t("finished.readBy", { name: item.user.name })
                : undefined;
            const amount = amountOf(item);
            const formatName =
              showsFormat && item.format
                ? t(`library:format.${item.format}`)
                : undefined;
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={[
                  item.book.title,
                  authors,
                  reader,
                  amount,
                  formatName,
                ]
                  .filter(Boolean)
                  .join(", ")}
                onPress={() => {
                  router.back();
                  openBook("/statistics", item.book.id);
                }}
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}
              >
                <BookCover
                  id={item.book.id}
                  title={item.book.title}
                  authors={item.book.authors}
                  thumbnailUrl={item.book.thumbnailUrl}
                  size="spine"
                  width={36}
                />
                <View style={styles.meta}>
                  <Text numberOfLines={2} style={styles.title}>
                    {item.book.title}
                  </Text>
                  {authors !== "" && (
                    <Text numberOfLines={1} style={styles.authors}>
                      {authors}
                    </Text>
                  )}
                  {reader && (
                    <Text numberOfLines={1} style={styles.reader}>
                      {reader}
                    </Text>
                  )}
                </View>
                {amount && <Text style={styles.amount}>{amount}</Text>}
                {showsFormat && (
                  // As wide without an icon, so that the columns line up.
                  <View style={styles.format}>
                    {item.format && (
                      <FormatSymbol
                        format={item.format}
                        size={19}
                        color={colors.inkMuted}
                      />
                    )}
                  </View>
                )}
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    sheet: { flex: 1, paddingTop: 20 },
    header: { ...readableColumn, paddingHorizontal: 20, paddingBottom: 8 },
    heading: {
      ...titleFont,
      fontSize: 22,
      lineHeight: 28,
      color: colors.ink,
    },
    empty: { ...readableColumn, paddingHorizontal: 20, paddingTop: 8 },
    emptyText: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    list: { ...readableColumn },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingHorizontal: 20,
      paddingVertical: 10,
    },
    pressed: { opacity: 0.7 },
    meta: { flex: 1, gap: 2 },
    title: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
    authors: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
    reader: { fontSize: 12, lineHeight: 16, color: colors.inkMuted },
    amount: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: "600",
      color: colors.ink,
      fontVariant: ["tabular-nums"],
    },
    format: { width: 20, alignItems: "flex-end" },
    separator: { height: 1, marginLeft: 68, backgroundColor: colors.border },
  }),
);
