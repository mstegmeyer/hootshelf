import { router, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { finishedInMonth } from "../../data/statistics.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { BookCover } from "../books/book-cover.tsx";
import { openBook } from "../shell/chosen-book.ts";
import { readableColumn } from "../shell/layout.ts";
import { titleFont } from "../shell/title-font.ts";

/**
 * The books behind one month of the books chart: of one user, or of the
 * household when `userId` is missing, where each row names its reader.
 */
export function FinishedMonthSheet() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("statistics");
  const format = useFormat();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    userId?: string;
    year: string;
    month: string;
  }>();
  const userId = params.userId || undefined;
  const year = Number(params.year);
  const month = Number(params.month);
  const valid =
    Number.isInteger(year) &&
    Number.isInteger(month) &&
    month >= 1 &&
    month <= 12;
  const finished = useLocalData((db) =>
    valid ? finishedInMonth(db, { userId, year, month }) : null,
  );
  if (!valid || !finished) return null;

  const monthName = format.monthYear(
    `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-01`,
  );

  return (
    <View collapsable={false} style={styles.sheet}>
      <View style={styles.header}>
        <Text style={styles.heading} accessibilityRole="header">
          {t("finished.title", { month: monthName })}
        </Text>
      </View>
      {finished.items.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>
            {t("finished.none", { month: monthName })}
          </Text>
        </View>
      ) : (
        <FlatList
          data={finished.items}
          keyExtractor={(item) => item.readingId}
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
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={[item.book.title, authors, reader]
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
    separator: { height: 1, marginLeft: 68, backgroundColor: colors.border },
  }),
);
