import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { coverColor } from "../books/book-cover.tsx";
import { Rows, rowStylesThemed, Section } from "../books/section.tsx";
import { RowButton } from "../shell/form-controls.tsx";
import { useSharers } from "./shared-people.ts";

/**
 * Who shares highlights on a book's page, and how many; the passages only on
 * "Show", so that nothing gives away the plot.
 */
export function SharedHighlights({ bookId }: { bookId: string }) {
  const { t } = useTranslation("marks");
  const { number } = useFormat();
  const rowStyles = useThemed(rowStylesThemed);
  const styles = useThemed(themedStyles);
  const sharers = useSharers(bookId);
  if (sharers.length === 0) return null;
  return (
    <Section title={t("sharedHighlights")}>
      <Rows>
        {sharers.map((person) => (
          <View key={person.id} style={styles.row}>
            <View
              style={[
                styles.avatar,
                { backgroundColor: coverColor(person.id) },
              ]}
            >
              <Text style={styles.initial}>
                {person.name.charAt(0).toUpperCase()}
              </Text>
            </View>
            <Text style={[rowStyles.rowTitle, styles.who]}>
              {t("sharedBy", {
                name: person.label,
                count: person.entries.length,
                formatted: number(person.entries.length),
              })}
            </Text>
            <RowButton
              label={t("show")}
              onPress={() =>
                router.push({
                  pathname: "/shared-highlights",
                  params: { bookId, userId: person.id },
                })
              }
            />
          </View>
        ))}
      </Rows>
    </Section>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    avatar: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: "center",
      justifyContent: "center",
    },
    initial: { fontSize: 14, fontWeight: "600", color: colors.white },
    who: { flex: 1 },
  }),
);
