import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import type { BookDetail } from "../../data/library.ts";
import { useFormat } from "../../format.ts";
import { colors } from "../../theme.ts";
import { Rows, Section } from "../books/section.tsx";

/** The book's audiobook: its length and size, until the phone can play it. */
export function Audiobook({ book }: { book: BookDetail }) {
  const { t } = useTranslation("books");
  const format = useFormat();
  const files = book.files.filter((file) => file.format === "audio");
  if (files.length === 0) return null;

  return (
    <Section title={t("audiobook.title")}>
      <Rows>
        {files.map((file, index) => (
          <View key={file.id} style={[styles.row, index > 0 && styles.rowLine]}>
            <Text style={styles.text}>
              {[
                file.duration ? format.length(file.duration) : null,
                format.fileSize(file.size),
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          </View>
        ))}
      </Rows>
    </Section>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: 14, paddingVertical: 12 },
  rowLine: { borderTopWidth: 1, borderTopColor: colors.border },
  text: { fontSize: 15, lineHeight: 20, color: colors.ink },
});
