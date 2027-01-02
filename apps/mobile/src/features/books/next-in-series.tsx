import { usePathname } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import type { BookDetail } from "../../data/library.ts";
import { nextBooks } from "../../data/reading.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useSession } from "../session/session.ts";
import { Chevron } from "../shell/chevron.tsx";
import { tabOfPath } from "../shell/chosen-book.ts";
import { CoverLink } from "../shell/cover-link.tsx";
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
      <CoverLink
        tab={tabOfPath(pathname)}
        bookId={next.bookId}
        role="link"
        style={styles.row}
        pressedStyle={styles.pressed}
      >
        {(source) => (
          <>
            {source(
              <BookCover
                id={next.bookId}
                title={next.title}
                authors={next.authors}
                thumbnailUrl={next.thumbnailUrl}
                coverUrl={next.coverUrl}
                size="grid"
                width={44}
              />,
            )}
            <View style={styles.text}>
              <Text style={styles.title}>{next.title}</Text>
              {details !== "" && <Text style={styles.detail}>{details}</Text>}
            </View>
            <Chevron direction="right" />
          </>
        )}
      </CoverLink>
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
