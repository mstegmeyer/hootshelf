import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { useFormat } from "../../format.ts";
import { useThemed } from "../../use-colors.ts";
import { Rows, rowStylesThemed, Section } from "../books/section.tsx";
import { RowButton } from "../shell/form-controls.tsx";
import { useMarks } from "./use-marks.ts";

/** "Your bookmarks" on a book's page, when there are any. */
export function BookMarks({ bookId }: { bookId: string }) {
  const { t } = useTranslation("marks");
  const { number } = useFormat();
  const styles = useThemed(rowStylesThemed);
  const count = useMarks(bookId).length;
  if (count === 0) return null;
  return (
    <Section title={t("yours")}>
      <Rows>
        <View style={styles.row}>
          <View style={styles.rowBeside}>
            <Text style={styles.rowTitle}>
              {t("count", { count, formatted: number(count) })}
            </Text>
          </View>
          <RowButton
            label={t("show")}
            onPress={() =>
              router.push({ pathname: "/book-marks", params: { bookId } })
            }
          />
        </View>
      </Rows>
    </Section>
  );
}
