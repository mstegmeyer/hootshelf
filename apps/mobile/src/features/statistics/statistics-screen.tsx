import { listeningChart, perDayDisplay, toIsoDate } from "@hootshelf/core";
import { router, Stack, useFocusEffect, useNavigation } from "expo-router";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  listMembers,
  statistics,
  statisticsYears,
} from "../../data/statistics.ts";
import { useFormat } from "../../format.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { FormatSymbol } from "../books/format-symbol.tsx";
import { useGenreName } from "../genres/genre-name.ts";
import { useMiniPlayerInset } from "../player/mini-player.tsx";
import { useSession } from "../session/session.ts";
import { announce } from "../shell/announce.tsx";
import { Chevron } from "../shell/chevron.tsx";
import { readableColumn } from "../shell/layout.ts";
import { SegmentedControl } from "../shell/segmented-control.tsx";
import { titleFont } from "../shell/title-font.ts";
import { NotLoaded } from "../sync/not-loaded.tsx";
import {
  useLoadState,
  usePullToRefresh,
  useSyncState,
} from "../sync/refresh.ts";
import { BarRows } from "./bar-rows.tsx";
import { showBooks } from "./books-sheet.tsx";
import { Card } from "./card.tsx";
import { GoalSection } from "./goal-card.tsx";
import { MonthChart } from "./month-chart.tsx";

const household = "household";

/** One minute in milliseconds, the unit of a listening tile. */
const minuteMs = 60_000;

/** One person's or the household's reading in a year, as the web's Statistics page at phone width. */
export function StatisticsScreen() {
  const { t } = useTranslation("common");
  const state = useLoadState();
  return state === "loaded" ? (
    <StatisticsPage />
  ) : (
    <NotLoaded state={state} title={t("nav.statistics")} />
  );
}

function StatisticsPage() {
  const styles = useThemed(themedStyles);
  const { t, i18n } = useTranslation([
    "statistics",
    "genres",
    "common",
    "library",
  ]);
  const colors = useColors();
  const { readFormat } = useSyncState();
  const format = useFormat();
  const genreName = useGenreName();
  const userId = useSession().user?.id;
  const today = new Date();
  const todayIso = toIsoDate(today);
  const thisYear = today.getFullYear();
  const [year, setYear] = useState(thisYear);
  // The tab stays mounted, so a year picked here would otherwise outlive the
  // visit. Only leaving the tab ends it: a sheet or a pushed page blurs this
  // screen too, but the tab stays the chosen one.
  const navigation = useNavigation();
  useFocusEffect(
    useCallback(
      () => () => {
        const tabs = navigation.getParent()?.getState();
        if (tabs?.routes[tabs.index]?.name !== "statistics") setYear(thisYear);
      },
      [navigation, thisYear],
    ),
  );
  const showYear = (next: number) => {
    setYear(next);
    announce(String(next));
  };
  const [chosen, setChosen] = useState<string>();
  const members = useLocalData(listMembers).items;
  const who = chosen ?? userId ?? household;
  const shownUser = who === household ? undefined : who;
  const { refreshing, onRefresh } = usePullToRefresh();
  const miniInset = useMiniPlayerInset();
  const stats = useLocalData((db) => statistics(db, shownUser, year, todayIso));
  const listening = stats && listeningChart(stats.timePerMonth);
  const pagesDisplay =
    stats && perDayDisplay(stats.pagesRead, stats.pagesPerDay, 1);
  const timeDisplay =
    stats && perDayDisplay(stats.timeListened, stats.timePerDay, minuteMs);

  const me = members.find((member) => member.id === userId);
  const choices = [
    ...(me ? [me] : []),
    ...members.filter((member) => member !== me),
    { id: household, name: t("household") },
  ];
  const name = members.find((member) => member.id === who)?.name;
  const years = statisticsYears(thisYear, stats?.years ?? []);
  const isSelf = who !== household && who === userId;
  const collator = new Intl.Collator(i18n.resolvedLanguage);
  const currentMonth = year === thisYear ? today.getMonth() : null;

  return (
    <>
      <Stack.Screen options={{ title: t("common:nav.statistics") }} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.content, { marginBottom: miniInset }]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <Text style={styles.subtitle}>
          {name
            ? t("subtitle", { name, year })
            : t("subtitleHousehold", { year })}
        </Text>
        <SegmentedControl
          label={t("whose")}
          value={who}
          options={choices.map((choice) => ({
            value: choice.id,
            label: choice.name,
          }))}
          onChange={setChosen}
          fitted
        />
        <View style={styles.stepper}>
          <StepButton
            label={t("previousYear")}
            direction="left"
            disabled={year <= Math.min(...years)}
            onPress={() => showYear(year - 1)}
          />
          <Text style={styles.year}>{year}</Text>
          <StepButton
            label={t("nextYear")}
            direction="right"
            disabled={year >= Math.max(...years)}
            onPress={() => showYear(year + 1)}
          />
        </View>
        {stats && (
          <>
            <GoalSection
              year={year}
              isHousehold={who === household}
              isSelf={isSelf}
              goal={stats.goal}
              memberGoals={stats.memberGoals}
              onEdit={() =>
                router.push({
                  pathname: "/reading-goal",
                  params: { year: String(year) },
                })
              }
            />
            <View style={styles.tiles}>
              <Tile
                label={t("tiles.booksFinished")}
                value={format.number(stats.booksFinished)}
              />
              <Tile
                label={t("tiles.pagesRead")}
                value={format.number(stats.pagesRead)}
              />
              <Tile
                label={t("tiles.pagesPerDay")}
                value={
                  pagesDisplay === "underOne"
                    ? t("tiles.underOne")
                    : format.number(stats.pagesPerDay)
                }
              />
              {listening && (
                <Tile
                  label={t("tiles.timeListened")}
                  value={format.length(stats.timeListened)}
                  note={
                    timeDisplay === "underOne"
                      ? t("tiles.perDayUnderOne")
                      : timeDisplay === "value"
                        ? t("tiles.perDay", {
                            value: format.length(stats.timePerDay),
                          })
                        : undefined
                  }
                />
              )}
              <Tile
                label={t("tiles.outside")}
                value={format.number(stats.notInLibrary)}
              />
              {stats.averageRating !== null && (
                <Tile
                  label={t("tiles.averageRating")}
                  value={format.number(stats.averageRating)}
                  note={t("tiles.outOfFive")}
                />
              )}
            </View>
            <MonthChart
              title={t("charts.booksPerMonth")}
              unit={t("charts.books")}
              values={stats.booksPerMonth}
              currentMonth={currentMonth}
              monthLabel={(i, month) =>
                t("charts.monthBooks", {
                  month,
                  count: stats.booksPerMonth[i] ?? 0,
                })
              }
              onSelectMonth={(month) =>
                showBooks(shownUser, { kind: "finished", year, month })
              }
            />
            <MonthChart
              title={t("charts.pagesPerMonth")}
              unit={t("charts.pages")}
              values={stats.pagesPerMonth}
              currentMonth={currentMonth}
              monthLabel={(i, month) =>
                t("charts.monthPages", {
                  month,
                  count: stats.pagesPerMonth[i] ?? 0,
                  value: format.number(stats.pagesPerMonth[i] ?? 0),
                })
              }
              onSelectMonth={(month) =>
                showBooks(shownUser, { kind: "pages", year, month })
              }
            />
            {listening && (
              <MonthChart
                title={
                  listening.unit === "hours"
                    ? t("charts.hoursPerMonth")
                    : t("charts.minutesPerMonth")
                }
                unit={
                  listening.unit === "hours"
                    ? t("charts.hours")
                    : t("charts.minutes")
                }
                values={listening.values}
                currentMonth={currentMonth}
                monthLabel={(i, month) =>
                  t("charts.monthTime", {
                    month,
                    length: format.length(stats.timePerMonth[i] ?? 0),
                  })
                }
                onSelectMonth={(month) =>
                  showBooks(shownUser, { kind: "time", year, month })
                }
              />
            )}
            <Card title={t("perYear.title")}>
              <BarRows
                rows={[
                  ...stats.booksPerYear.map((row) => ({
                    label: String(row.year),
                    books: row.books,
                    onPress: () =>
                      showBooks(shownUser, {
                        kind: "finished",
                        year: row.year,
                      }),
                  })),
                  ...(stats.undated
                    ? [
                        {
                          label: t("perYear.undated"),
                          books: stats.undated,
                          onPress: () =>
                            showBooks(shownUser, { kind: "undated" }),
                        },
                      ]
                    : []),
                ]}
              />
              <Text style={styles.note}>
                {t("perYear.allTime", { count: stats.allTime })}
                {stats.booksPerYear.some((row) => row.year === thisYear) &&
                  ` ${t("perYear.untilToday", {
                    year: thisYear,
                    date: format.dayMonth(today),
                  })}`}
              </Text>
            </Card>
            {readFormat &&
              stats.byFormat.some((row) => row.format !== null) && (
                <Card title={t("byFormat.title")}>
                  <BarRows
                    wideLabels
                    rows={stats.byFormat.map((row) => {
                      const label = row.format
                        ? t(`library:format.${row.format}`)
                        : t("byFormat.none");
                      return {
                        id: row.format ?? "none",
                        label,
                        books: row.books,
                        muted: row.format === null,
                        icon: (
                          <View style={styles.formatIcon}>
                            {row.format && (
                              <FormatSymbol
                                format={row.format}
                                size={17}
                                color={colors.inkMuted}
                              />
                            )}
                          </View>
                        ),
                        onPress: () =>
                          showBooks(shownUser, {
                            kind: "format",
                            year,
                            format: row.format ?? "none",
                            name: label,
                          }),
                      };
                    })}
                  />
                </Card>
              )}
            <Card title={t("byGenre.title")}>
              {stats.byGenre.length === 0 ? (
                <Text style={styles.note}>{t("byGenre.none", { year })}</Text>
              ) : (
                <BarRows
                  wideLabels
                  // The server's order (most first, no genre last); ties
                  // alphabetically by the names this language shows.
                  rows={stats.byGenre
                    .map((row) => ({
                      id: row.genre?.id ?? "none",
                      label: row.genre
                        ? genreName(row.genre)
                        : t("genres:none"),
                      books: row.books,
                      none: row.genre === null,
                    }))
                    .map((row) => ({
                      ...row,
                      onPress: () =>
                        showBooks(shownUser, {
                          kind: "genre",
                          year,
                          genreId: row.id,
                          genre: row.label,
                        }),
                    }))
                    .sort(
                      (a, b) =>
                        Number(a.none) - Number(b.none) ||
                        b.books - a.books ||
                        collator.compare(a.label, b.label),
                    )}
                />
              )}
            </Card>
          </>
        )}
      </ScrollView>
    </>
  );
}

function StepButton({
  label,
  direction,
  disabled,
  onPress,
}: {
  label: string;
  direction: "left" | "right";
  disabled: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={styles.step}
    >
      <Chevron
        direction={direction}
        color={disabled ? colors.control : colors.ink}
      />
    </Pressable>
  );
}

function Tile({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note?: string;
}) {
  const styles = useThemed(themedStyles);
  return (
    <View
      accessible
      accessibilityLabel={
        note ? `${label}, ${value}, ${note}` : `${label}, ${value}`
      }
      style={styles.tile}
    >
      <Text style={styles.tileLabel}>{label}</Text>
      <Text style={styles.tileValue}>{value}</Text>
      {note && <Text style={styles.tileNote}>{note}</Text>}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { ...readableColumn, padding: 16, paddingBottom: 32, gap: 12 },
    subtitle: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    stepper: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
    },
    step: {
      width: 44,
      height: 44,
      alignItems: "center",
      justifyContent: "center",
    },
    year: {
      minWidth: 44,
      fontSize: 16,
      fontWeight: "600",
      color: colors.ink,
      textAlign: "center",
      fontVariant: ["tabular-nums"],
    },
    tiles: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    tile: {
      flexBasis: "48%",
      flexGrow: 1,
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.surface,
    },
    tileLabel: { fontSize: 12, lineHeight: 16, color: colors.inkMuted },
    tileValue: {
      ...titleFont,
      fontSize: 24,
      lineHeight: 30,
      color: colors.ink,
      fontVariant: ["tabular-nums"],
    },
    tileNote: { fontSize: 12, lineHeight: 16, color: colors.inkMuted },
    formatIcon: { width: 18 },
    note: { fontSize: 13, lineHeight: 20, color: colors.inkMuted },
  }),
);
