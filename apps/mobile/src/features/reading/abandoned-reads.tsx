import { useTranslation } from "react-i18next";
import { StyleSheet, Text } from "react-native";
import { listAbandoned, type ReadingItem } from "../../data/reading.ts";
import { useFormat } from "../../format.ts";
import { colors } from "../../theme.ts";
import { useLocalData } from "../../use-local-data.ts";
import { Rows, Section } from "../books/section.tsx";
import { useSession } from "../session/session.ts";
import { ReadRow } from "./read-row.tsx";

export function AbandonedReads() {
  const { t } = useTranslation("reading");
  const format = useFormat();
  const userId = useSession().user?.id ?? "";
  const { items, total } = useLocalData((db) => listAbandoned(db, userId));

  const gotTo = ({ page, book }: ReadingItem) => {
    if (page === null) return null;
    return book.pageCount
      ? t("pageOf", { page, total: book.pageCount })
      : t("page", { page });
  };

  return (
    <Section title={t("abandoned.title")}>
      {total === 0 ? (
        <Text style={styles.empty}>{t("abandoned.empty")}</Text>
      ) : (
        <Rows>
          {items.map((item, index) => (
            <ReadRow
              key={item.id}
              item={item}
              first={index === 0}
              meta={[
                item.endedOn &&
                  t("book.stoppedOn", { date: format.day(item.endedOn) }),
                gotTo(item),
              ]
                .filter(Boolean)
                .join(" · ")}
            />
          ))}
        </Rows>
      )}
    </Section>
  );
}

const styles = StyleSheet.create({
  empty: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
});
