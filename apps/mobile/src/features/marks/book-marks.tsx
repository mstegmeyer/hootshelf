import { marksMarkdown } from "@hootshelf/core";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import type { BookDetail } from "../../data/library.ts";
import { useFormat } from "../../format.ts";
import { useThemed } from "../../use-colors.ts";
import { Rows, rowStylesThemed, Section } from "../books/section.tsx";
import { RowButton, SecondaryButton } from "../shell/form-controls.tsx";
import { useSyncState } from "../sync/refresh.ts";
import { exportMarks } from "./export-marks.ts";
import { useMarks } from "./use-marks.ts";

/** The person's bookmarks and highlights on a book's page, when there are any. */
export function BookMarks({ book }: { book: BookDetail }) {
  const { t } = useTranslation("marks");
  const { number } = useFormat();
  const styles = useThemed(rowStylesThemed);
  const highlightsOffered = useSyncState().highlights;
  const marks = useMarks(book.id);
  if (marks.length === 0) return null;

  const highlights = marks.filter((mark) => mark.kind === "highlight").length;
  const bookmarks = marks.length - highlights;
  const counted = [
    bookmarks > 0 &&
      t("count", { count: bookmarks, formatted: number(bookmarks) }),
    highlights > 0 &&
      t("highlightCount", {
        count: highlights,
        formatted: number(highlights),
      }),
  ]
    .filter(Boolean)
    .join(" · ");
  const markdown = highlightsOffered
    ? marksMarkdown({
        title: book.title,
        authors: book.authors,
        pageCount: book.pageCount,
        marks,
        labels: {
          earlier: t("earlier"),
          page: (page) => t("page", { page }),
          colours: {
            yellow: t("yellow"),
            green: t("green"),
            blue: t("blue"),
            pink: t("pink"),
          },
        },
      })
    : null;
  const show = () =>
    router.push({ pathname: "/book-marks", params: { bookId: book.id } });

  return (
    <Section title={highlightsOffered ? t("yoursAll") : t("yours")}>
      <Rows>
        {highlightsOffered ? (
          <View style={own.card}>
            <Text style={styles.rowTitle}>{counted}</Text>
            <SecondaryButton label={t("show")} onPress={show} />
            {markdown && (
              <SecondaryButton
                label={t("exportMarkdown")}
                symbol="square.and.arrow.up"
                onPress={() =>
                  void exportMarks(
                    t("exportName", { title: book.title }),
                    markdown,
                  ).catch(() => {})
                }
              />
            )}
          </View>
        ) : (
          <View style={styles.row}>
            <View style={styles.rowBeside}>
              <Text style={styles.rowTitle}>{counted}</Text>
            </View>
            <RowButton label={t("show")} onPress={show} />
          </View>
        )}
      </Rows>
    </Section>
  );
}

const own = StyleSheet.create({ card: { padding: 14, gap: 10 } });
