import { router, Stack, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { FlatList, StyleSheet, Text, View } from "react-native";
import {
  finishedByMonth,
  listFinished,
  type ReadingItem,
} from "../../data/reading.ts";
import {
  finishedIn,
  finishedUndated,
  listMembers,
} from "../../data/statistics.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { usePageEnd } from "../player/mini-player.tsx";
import { useIsCleared } from "../reading/clear-status.ts";
import { useSession } from "../session/session.ts";
import { openBook, rootPath } from "../shell/chosen-book.ts";
import { TextButton } from "../shell/form-controls.tsx";
import { pageMargin, readableColumn } from "../shell/layout.ts";
import { openFromPage } from "../shell/open-from-page.ts";
import { usePullToRefresh } from "../sync/refresh.ts";
import { useWaitingIds } from "../sync/waiting-mark.tsx";
import { CoverRow, type RowBook } from "./cover-row.tsx";
import { capitalized } from "./month-line.tsx";

type Shelf = { key: string; name: string; books: RowBook[] };

/** What somebody finished in a year, a shelf for each month, the latest first, and what has no date. */
function useFinishedShelves(userId: string, year: number) {
  const { t } = useTranslation("journal");
  const format = useFormat();
  const finished = useLocalData((db) => listFinished(db, userId, year)).items;
  const undated = useLocalData((db) => listFinished(db, userId, "undated"));
  const formats = useLocalData(
    (db) =>
      new Map(
        [
          ...(finishedIn(db, { userId, year })?.items ?? []),
          ...(finishedUndated(db, userId)?.items ?? []),
        ].map((read) => [read.readingId, read.format]),
      ),
  );
  const isCleared = useIsCleared();
  const waiting = useWaitingIds().readings;

  const left = (items: ReadingItem[]) =>
    items.filter(({ id }) => !isCleared({ id, status: "read" }));
  const rowBook = ({ id, book, endedOn, rating }: ReadingItem): RowBook => ({
    key: id,
    book,
    line: endedOn && format.day(endedOn),
    format: formats.get(id),
    rating,
    waiting: waiting.has(id),
  });
  const months = finishedByMonth(left(finished)).map(
    ({ month, items }): Shelf => ({
      key: String(month),
      name: capitalized(format.month(month - 1, "long")),
      books: items.map(rowBook),
    }),
  );
  const rest: Shelf = {
    key: "undated",
    name: t("years.undated"),
    books: left(undated.items).map(rowBook),
  };
  return { months, undated: rest.books.length > 0 ? rest : null };
}

const changeEntry = ({ key, book }: RowBook) =>
  router.push({
    pathname: "/edit-reading",
    params: { bookId: book.id, readingId: key },
  });

const monthsShown = 3;

/** The latest months of a year, and the way to all of it. */
export function FinishedShelves({
  userId,
  year,
}: {
  userId: string;
  year: number;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["journal", "reading"]);
  const { months, undated } = useFinishedShelves(userId, year);
  const own = useSession().user?.id === userId;
  return (
    <View style={styles.shelves}>
      {months.length === 0 ? (
        <Text style={styles.empty}>
          {t("reading:finished.empty", { year })}
        </Text>
      ) : (
        months
          .slice(0, monthsShown)
          .map((shelf) => (
            <FinishedShelf
              key={shelf.key}
              shelf={shelf}
              own={own}
              onOpen={(bookId) => openBook(rootPath.journal, bookId)}
            />
          ))
      )}
      {(months.length > monthsShown || undated) && (
        <View style={styles.more}>
          <TextButton
            label={t("lists.wholeYear")}
            onPress={() =>
              router.push({
                pathname: "/journal/finished",
                params: { userId, year: String(year) },
              })
            }
          />
        </View>
      )}
    </View>
  );
}

function FinishedShelf({
  shelf: { name, books },
  onOpen,
  own,
}: {
  shelf: Shelf;
  onOpen: (bookId: string) => void;
  /** Whether these are one's own, whose entries can be changed. */
  own: boolean;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("journal");
  const format = useFormat();
  return (
    <View style={styles.shelf}>
      <View style={styles.heading}>
        <Text style={styles.name} accessibilityRole="header">
          {name}
        </Text>
        <Text style={styles.count}>
          {t("books", {
            count: books.length,
            value: format.number(books.length),
          })}
        </Text>
      </View>
      <CoverRow
        books={books}
        says="day"
        onOpen={onOpen}
        onChange={own ? changeEntry : undefined}
      />
    </View>
  );
}

/** Everything somebody finished in a year, then what has no date. */
export function FinishedScreen() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["reading", "statistics"]);
  const params = useLocalSearchParams<{ userId: string; year: string }>();
  const year = Number(params.year);
  const myId = useSession().user?.id;
  const reader = useLocalData(listMembers).items.find(
    ({ id }) => id === params.userId,
  );
  const { months, undated } = useFinishedShelves(params.userId, year);
  const { inset, scroll } = usePageEnd();
  const { refreshing, onRefresh } = usePullToRefresh();
  return (
    <>
      <Stack.Screen
        options={{ title: t("statistics:finished.inYear", { year }) }}
      />
      <FlatList
        {...scroll}
        data={undated ? [...months, undated] : months}
        keyExtractor={({ key }) => key}
        renderItem={({ item }) => (
          <FinishedShelf
            shelf={item}
            own={params.userId === myId}
            onOpen={(id) => openFromPage("journal", id)}
          />
        )}
        initialNumToRender={4}
        maxToRenderPerBatch={4}
        windowSize={5}
        ItemSeparatorComponent={() => <View style={styles.between} />}
        ListHeaderComponent={
          reader && reader.id !== myId ? (
            <Text style={styles.reader}>
              {t("statistics:finished.readBy", { name: reader.name })}
            </Text>
          ) : undefined
        }
        ListEmptyComponent={
          <Text style={styles.empty}>{t("finished.empty", { year })}</Text>
        }
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.content, { paddingBottom: 32 + inset }]}
        refreshing={refreshing}
        onRefresh={onRefresh}
      />
    </>
  );
}

const shelfGap = 24;

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { ...readableColumn, padding: pageMargin },
    shelves: { gap: shelfGap },
    between: { height: shelfGap },
    shelf: { gap: 10 },
    heading: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "baseline",
      justifyContent: "space-between",
      columnGap: 12,
    },
    name: {
      fontSize: 17,
      lineHeight: 23,
      fontWeight: "600",
      color: colors.ink,
    },
    count: {
      fontSize: 15,
      lineHeight: 20,
      fontVariant: ["tabular-nums"],
      color: colors.inkMuted,
    },
    reader: {
      marginBottom: 16,
      fontSize: 15,
      lineHeight: 20,
      color: colors.inkMuted,
    },
    empty: { fontSize: 15, lineHeight: 22, color: colors.inkMuted },
    more: { alignItems: "flex-start" },
  }),
);
