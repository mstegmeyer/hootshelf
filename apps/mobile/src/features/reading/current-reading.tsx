import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { listCurrent, type ReadingItem } from "../../data/reading.ts";
import { useFormat } from "../../format.ts";
import { colors, fonts } from "../../theme.ts";
import { useLocalData } from "../../use-local-data.ts";
import { BookCover } from "../books/book-cover.tsx";
import { Section } from "../books/section.tsx";
import { useSession } from "../session/session.ts";
import { PageReached } from "./book-reading.tsx";
import { openBook } from "./open-book.ts";

/** What the book is when it is not on a shelf of the household. */
function OutsideBadge({ item }: { item: ReadingItem }) {
  const { t } = useTranslation("reading");
  return (
    <View style={styles.badge}>
      <Text style={styles.badgeText}>
        {item.borrowedFrom
          ? t("borrowedFrom", { name: item.borrowedFrom })
          : t("notInLibrary")}
      </Text>
    </View>
  );
}

export function CurrentReading() {
  const { t } = useTranslation("reading");
  const format = useFormat();
  const userId = useSession().user?.id ?? "";
  const { items } = useLocalData((db) => listCurrent(db, userId));

  return (
    <Section title={t("current.title")}>
      {items.length === 0 ? (
        <Text style={styles.empty}>{t("current.empty")}</Text>
      ) : (
        <View style={styles.list}>
          {items.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={`${item.book.title}, ${item.book.authors.join(", ")}`}
              onPress={() => openBook(item.book.id)}
              style={({ pressed }) => [styles.card, pressed && styles.pressed]}
            >
              <BookCover
                id={item.book.id}
                title={item.book.title}
                authors={item.book.authors}
                thumbnailUrl={item.book.thumbnailUrl}
                size="small"
                width={64}
              />
              <View style={styles.text}>
                <Text style={styles.title}>{item.book.title}</Text>
                <Text style={styles.author}>
                  {[
                    item.book.authors.join(", "),
                    item.startedOn &&
                      t("current.started", {
                        date: format.day(item.startedOn),
                      }),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
                {!item.inLibrary && <OutsideBadge item={item} />}
                <View style={styles.progress}>
                  <PageReached
                    page={item.page}
                    pageCount={item.book.pageCount}
                  />
                </View>
              </View>
            </Pressable>
          ))}
        </View>
      )}
    </Section>
  );
}

const styles = StyleSheet.create({
  list: { gap: 12 },
  card: {
    flexDirection: "row",
    gap: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  pressed: { opacity: 0.7 },
  text: { flex: 1, gap: 2 },
  title: {
    fontFamily: fonts.title,
    fontSize: 17,
    lineHeight: 22,
    color: colors.ink,
  },
  author: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
  badge: {
    alignSelf: "flex-start",
    marginTop: 2,
    paddingHorizontal: 8,
    borderRadius: 10,
    backgroundColor: "#e6e9e3",
  },
  badgeText: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "500",
    color: colors.inkNav,
  },
  progress: { marginTop: "auto", paddingTop: 10 },
  empty: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
});
