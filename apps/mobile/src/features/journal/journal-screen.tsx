import { fromIsoDate } from "@hootshelf/core";
import {
  router,
  Stack,
  useFocusEffect,
  useLocalSearchParams,
  useNavigation,
} from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  finishedIn,
  listMembers,
  type Statistics,
  statistics,
  statisticsYears,
} from "../../data/statistics.ts";
import type { Bar } from "../../data/statistics-bar.ts";
import { useFormat } from "../../format.ts";
import { fonts } from "../../theme.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useToday } from "../../use-today.ts";
import { useGenreName } from "../genres/genre-name.ts";
import { usePageEnd } from "../player/mini-player.tsx";
import { useIsCleared } from "../reading/clear-status.ts";
import { useSession } from "../session/session.ts";
import { announce } from "../shell/announce.tsx";
import { feel } from "../shell/feel.ts";
import { TextButton } from "../shell/form-controls.tsx";
import { pageMargin, readableColumn } from "../shell/layout.ts";
import { SegmentedControl } from "../shell/segmented-control.tsx";
import { Toolbar } from "../shell/toolbar";
import { TwoPane } from "../shell/two-pane.tsx";
import { BarRows } from "../statistics/bar-rows.tsx";
import { showBooks } from "../statistics/books-sheet.tsx";
import { NotLoaded } from "../sync/not-loaded.tsx";
import { useLoadState, usePullToRefresh } from "../sync/refresh.ts";
import { Goals } from "./goals.tsx";
import { JournalLists } from "./journal-lists.tsx";
import { JournalSection } from "./journal-section.tsx";
import { KindButtons } from "./kind-buttons.tsx";
import { ListenedBooks } from "./listened-books.tsx";
import { MonthLine } from "./month-line.tsx";
import { ReadingFigures } from "./reading-figures.tsx";
import { WantShelf } from "./want-shelf.tsx";
import { YearShelf } from "./year-shelf.tsx";
import { type ReadKind, readKinds } from "./year-shelf-layout.ts";

const household = "household";

/** What the page shows when its tab is opened: one's own running year as a whole. */
const atFirst = {
  who: undefined as string | undefined,
  year: undefined as number | undefined,
  month: null as number | null,
  kind: null as ReadKind | null,
};

/** One person's or the household's reading in a year. */
export function JournalScreen() {
  const { t } = useTranslation("common");
  const state = useLoadState();
  return (
    <TwoPane tab="journal">
      {state === "loaded" ? (
        <Journal />
      ) : (
        <NotLoaded state={state} title={t("nav.journal")} />
      )}
    </TwoPane>
  );
}

function Journal() {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const { t } = useTranslation(["journal", "statistics"]);
  const userId = useSession().user?.id;
  const today = useToday();
  const thisYear = Number(today.slice(0, 4));
  const [chosen, setChosen] = useState(atFirst);
  const choose = (next: Partial<typeof atFirst>) =>
    setChosen((now) => ({ ...now, ...next }));
  // A member's page opens the Journal on them.
  const { who: asked } = useLocalSearchParams<{ who?: string }>();
  useEffect(() => {
    if (!asked) return;
    setChosen({ ...atFirst, who: asked });
    router.setParams({ who: undefined });
  }, [asked]);
  // The tab stays mounted, so what was picked here would otherwise outlive the
  // visit. Only leaving the tab ends it: a sheet or a pushed page blurs this
  // screen too, but the tab stays the chosen one.
  const navigation = useNavigation();
  useFocusEffect(
    useCallback(
      () => () => {
        const tabs = navigation.getParent()?.getState();
        if (tabs?.routes[tabs.index]?.name !== "journal") setChosen(atFirst);
      },
      [navigation],
    ),
  );

  const members = useLocalData(listMembers).items;
  const me = members.find((member) => member.id === userId);
  const wanted = chosen.who ?? userId ?? household;
  // Somebody who was removed meanwhile is nobody's year any more.
  const who =
    wanted === household || members.some((member) => member.id === wanted)
      ? wanted
      : (me?.id ?? household);
  const shownUser = who === household ? undefined : who;
  const isSelf = who !== household && who === userId;
  const name = members.find((member) => member.id === who)?.name;
  const year = chosen.year ?? thisYear;
  const { month } = chosen;

  const stats = useLocalData((db) => statistics(db, shownUser, year, today));
  const reads = useFinishedReads(shownUser, year);
  const kinds = readKinds(reads);
  // A sync may take away the last book of the kind that was picked out.
  const kind = kinds.some((each) => each.kind === chosen.kind)
    ? chosen.kind
    : null;
  const years = statisticsYears(thisYear, [year, ...(stats?.years ?? [])]);
  const yearBefore = stats?.booksPerYear.findLast(
    (row) => row.year < year,
  )?.year;
  const { refreshing, onRefresh } = usePullToRefresh();
  const { inset, scroll } = usePageEnd();

  const title = isSelf
    ? t("title", { year })
    : name
      ? t("titleOf", { name, year })
      : t("titleHousehold", { year });
  const show = (bar: Bar) => showBooks(shownUser, bar);
  const choices = [
    ...(me ? [me] : []),
    ...members.filter((member) => member !== me),
    { id: household, name: t("statistics:household") },
  ];

  return (
    <>
      <Stack.Screen
        options={{
          title,
          headerLargeTitleStyle: {
            fontFamily: fonts.title,
            color: colors.ink,
            // iOS cuts a long title off, and with it the year.
            ...(title.length > longTitle && { fontSize: 27 }),
          },
        }}
      />
      {years.length > 1 && (
        <Toolbar placement="right">
          <Toolbar.Menu icon="calendar" accessibilityLabel={t("chooseYear")}>
            {years.map((each) => (
              <Toolbar.MenuAction
                key={each}
                isOn={each === year}
                onPress={() => {
                  if (each === year) return;
                  choose({ year: each, month: null, kind: null });
                  announce(String(each));
                }}
              >
                {String(each)}
              </Toolbar.MenuAction>
            ))}
          </Toolbar.Menu>
        </Toolbar>
      )}
      <ScrollView
        {...scroll}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.content, { paddingBottom: 32 + inset }]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {members.length > 1 && (
          <SegmentedControl
            label={t("statistics:whose")}
            value={who}
            options={choices.map((choice) => ({
              value: choice.id,
              label: choice.name,
            }))}
            onChange={(next) => {
              if (next !== who) choose({ who: next, month: null, kind: null });
            }}
            fitted
          />
        )}
        {isSelf && year === thisYear && <WantShelf />}
        {stats && (
          <>
            <View style={styles.year}>
              {kinds.length > 0 && (
                <KindButtons
                  total={reads.length}
                  kinds={kinds}
                  chosen={kind}
                  onChoose={(next) => choose({ kind: next })}
                />
              )}
              <YearShelf
                reads={reads}
                month={month}
                kind={kind}
                onPressMonth={(pressed) => {
                  feel("tick");
                  choose({ month: pressed === month ? null : pressed });
                }}
              />
              {reads.length === 0 ? (
                <>
                  <Text style={styles.empty}>
                    {year < thisYear
                      ? t("shelf.emptyPast", { year })
                      : isSelf
                        ? t("shelf.emptyYours", { year })
                        : t("shelf.emptyYet", { year })}
                  </Text>
                  {yearBefore !== undefined && (
                    <View style={styles.more}>
                      <TextButton
                        label={t("shelf.lookBack", { year: yearBefore })}
                        onPress={() => {
                          choose({ year: yearBefore, month: null, kind: null });
                          announce(String(yearBefore));
                        }}
                      />
                    </View>
                  )}
                </>
              ) : (
                <MonthLine
                  reads={reads}
                  stats={stats}
                  month={month}
                  kind={kind}
                  hasKinds={kinds.length > 0}
                  isHousehold={who === household}
                  onShowMonth={(shown) =>
                    show({ kind: "finished", year, month: shown + 1 })
                  }
                  onShowKind={(shown) =>
                    show({
                      kind: "format",
                      year,
                      format: shown,
                      name:
                        shown === "none"
                          ? t("statistics:byFormat.none")
                          : t(`kinds.${shown}`),
                    })
                  }
                />
              )}
            </View>
            <ReadingFigures
              stats={stats}
              onSelectMonth={(unit, shown) =>
                show({ kind: unit, year, month: shown })
              }
            />
            <ListenedBooks
              key={`${who} ${year}`}
              listened={stats.listened}
              year={year}
              namesListener={who === household}
              title={
                isSelf
                  ? t("listened.title")
                  : name
                    ? t("listened.titleOf", { name })
                    : t("listened.titleHousehold")
              }
            />
            <YearByYear stats={stats} today={today} onShow={show} />
            <Goals
              stats={stats}
              year={year}
              today={today}
              isHousehold={who === household}
              isSelf={isSelf}
            />
            {shownUser !== undefined && (
              <JournalLists
                key={`${who} ${year}`}
                userId={shownUser}
                year={year}
                isSelf={isSelf}
              />
            )}
            <Genres
              key={`genres ${who} ${year}`}
              stats={stats}
              year={year}
              onShow={show}
            />
          </>
        )}
      </ScrollView>
    </>
  );
}

/**
 * What was finished in the year, without what is cleared and can still be
 * brought back. A hook of its own, so that the React Compiler keeps the same
 * array until a book comes or goes: another one cuts short how books drop in.
 */
function useFinishedReads(userId: string | undefined, year: number) {
  const isCleared = useIsCleared();
  const reads = useLocalData(
    (db) => finishedIn(db, { userId, year })?.items ?? [],
  );
  return reads.filter(
    ({ readingId }) => !isCleared({ id: readingId, status: "read" }),
  );
}

/** From this many letters a title needs a smaller size on a phone. */
const longTitle = 17;

function YearByYear({
  stats,
  today,
  onShow,
}: {
  stats: Statistics;
  today: string;
  onShow: (bar: Bar) => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["journal", "statistics"]);
  const format = useFormat();
  const thisYear = Number(today.slice(0, 4));
  if (stats.allTime === 0) return null;
  return (
    <JournalSection title={t("years.title")}>
      <BarRows
        rows={[
          ...stats.booksPerYear.map((row) => ({
            label: String(row.year),
            books: row.books,
            onPress: () => onShow({ kind: "finished", year: row.year }),
          })),
          ...(stats.undated
            ? [
                {
                  label: t("years.undated"),
                  books: stats.undated,
                  onPress: () => onShow({ kind: "undated" }),
                },
              ]
            : []),
        ]}
      />
      <Text style={styles.note}>
        {t("statistics:perYear.allTime", { count: stats.allTime })}
        {stats.booksPerYear.some((row) => row.year === thisYear) &&
          ` ${t("statistics:perYear.untilToday", {
            year: thisYear,
            date: format.dayMonth(fromIsoDate(today)),
          })}`}
      </Text>
    </JournalSection>
  );
}

const genresShown = 5;

function Genres({
  stats,
  year,
  onShow,
}: {
  stats: Statistics;
  year: number;
  onShow: (bar: Bar) => void;
}) {
  const styles = useThemed(themedStyles);
  const { t, i18n } = useTranslation(["journal", "genres"]);
  const genreName = useGenreName();
  const [all, setAll] = useState(false);
  const collator = new Intl.Collator(i18n.resolvedLanguage);
  if (stats.byGenre.length === 0) return null;
  // The server's order (most first, no genre last); ties alphabetically by the
  // names this language shows.
  const rows = stats.byGenre
    .map((row) => ({
      id: row.genre?.id ?? "none",
      label: row.genre ? genreName(row.genre) : t("genres:none"),
      books: row.books,
      none: row.genre === null,
    }))
    .map((row) => ({
      ...row,
      onPress: () =>
        onShow({ kind: "genre", year, genreId: row.id, genre: row.label }),
    }))
    .sort(
      (a, b) =>
        Number(a.none) - Number(b.none) ||
        b.books - a.books ||
        collator.compare(a.label, b.label),
    );
  const more = rows.length - genresShown;
  return (
    <JournalSection title={t("genres:title")}>
      <BarRows wideLabels rows={all ? rows : rows.slice(0, genresShown)} />
      {!all && more > 0 && (
        <View style={styles.more}>
          <TextButton
            label={t("genres.more", { count: more })}
            onPress={() => setAll(true)}
          />
        </View>
      )}
    </JournalSection>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: {
      ...readableColumn,
      padding: pageMargin,
      gap: 30,
    },
    year: { gap: 16 },
    empty: { fontSize: 15, lineHeight: 22, color: colors.inkMuted },
    more: { alignItems: "flex-start" },
    note: { fontSize: 15, lineHeight: 21, color: colors.inkMuted },
  }),
);
