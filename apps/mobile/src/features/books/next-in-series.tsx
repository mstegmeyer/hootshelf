import { usePathname } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { BookDetail } from "../../data/library.ts";
import { nextBooks } from "../../data/reading.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useSession } from "../session/session.ts";
import { Chevron } from "../shell/chevron.tsx";
import { openBook } from "../shell/chosen-book.ts";
import { BookCover } from "./book-cover.tsx";
import { Section } from "./section.tsx";

/** The volume to read after this one, where there is one within reach. */
export function NextInSeries({ book }: { book: BookDetail }) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("books");
  const pathname = usePathname();
  const userId = useSession().user?.id ?? "";
  const next = useLocalData((db) => nextBooks(db, userId, book.id))?.items.find(
    (item) => item.why === "series",
  );
  if (!next || !book.series) return null;
  const details = [
    next.position !== null && t("head.next", { position: next.position }),
    next.locationPath.at(-1),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Section title={t("head.nextIn", { series: book.series.name })}>
      <Pressable
        accessibilityRole="link"
        onPress={() => openBook(pathname, next.bookId)}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      >
        <BookCover
          id={next.bookId}
          title={next.title}
          authors={next.authors}
          thumbnailUrl={next.thumbnailUrl}
          coverUrl={next.coverUrl}
          size="grid"
          width={44}
        />
        <View style={styles.text}>
          <Text style={styles.title}>{next.title}</Text>
          {details !== "" && <Text style={styles.detail}>{details}</Text>}
        </View>
        <Chevron direction="right" />
      </Pressable>
    </Section>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    row: {
      minHeight: 60,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
    },
    pressed: { opacity: 0.5 },
    text: { flex: 1, gap: 2 },
    title: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
    detail: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  }),
);
