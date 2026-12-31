import { clock, toIsoDate } from "@hootshelf/core";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text } from "react-native";
import { setReadingStatus } from "../../data/queue.ts";
import { listAbandoned, type ReadingItem } from "../../data/reading.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { Rows, Section } from "../books/section.tsx";
import { useSession } from "../session/session.ts";
import { RowButton } from "../shell/form-controls.tsx";
import { useWaitingIds } from "../sync/waiting-mark.tsx";
import { dropClearing, useIsCleared } from "./clear-status.ts";
import { ReadRow } from "./read-row.tsx";
import { useSaveFromList } from "./refusal.ts";

export function AbandonedReads() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("reading");
  const format = useFormat();
  const userId = useSession().user?.id ?? "";
  const isCleared = useIsCleared();
  const items = useLocalData((db) => listAbandoned(db, userId)).items.filter(
    ({ id }) => !isCleared({ id, status: "abandoned" }),
  );
  const waiting = useWaitingIds().readings;
  const save = useSaveFromList();
  const pickUp = (bookId: string) => {
    dropClearing(bookId);
    save((db, actor) =>
      setReadingStatus(db, actor, {
        bookId,
        status: "reading",
        date: toIsoDate(new Date()),
      }),
    );
  };

  const gotTo = ({ page, time, book }: ReadingItem) => {
    if (time !== null) {
      return book.duration
        ? t("timeOf", { time: clock(time), total: clock(book.duration) })
        : clock(time);
    }
    if (page === null) return null;
    return book.pageCount
      ? t("pageOf", { page, total: book.pageCount })
      : t("page", { page });
  };

  return (
    <Section title={t("abandoned.title")}>
      {items.length === 0 ? (
        <Text style={styles.empty}>{t("abandoned.empty")}</Text>
      ) : (
        <Rows>
          {items.map((item, index) => (
            <ReadRow
              key={item.id}
              item={item}
              first={index === 0}
              waiting={waiting.has(item.id)}
              meta={[
                item.endedOn &&
                  t("book.stoppedOn", { date: format.day(item.endedOn) }),
                gotTo(item),
              ]
                .filter(Boolean)
                .join(" · ")}
              action={
                <RowButton
                  label={t("abandoned.pickUp")}
                  onPress={() => pickUp(item.book.id)}
                />
              }
            />
          ))}
        </Rows>
      )}
    </Section>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    empty: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
  }),
);
