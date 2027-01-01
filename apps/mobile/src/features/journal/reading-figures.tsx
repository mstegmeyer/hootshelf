import { listeningChart, perDayDisplay } from "@hootshelf/core";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import type { Statistics } from "../../data/statistics.ts";
import { useFormat } from "../../format.ts";
import { fonts } from "../../theme.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { PlatformSymbol, type SymbolName } from "../shell/symbol.tsx";
import { chartGrowth, MonthChart } from "../statistics/month-chart.tsx";
import { JournalSection } from "./journal-section.tsx";

const minuteMs = 60_000;

const highest = (values: number[]) => values.indexOf(Math.max(...values));

/** What was read and listened to in a year, each only where there is something. */
export function ReadingFigures({
  stats,
  onSelectMonth,
}: {
  stats: Statistics;
  /** A month from 1 to 12, as the charts give it. */
  onSelectMonth: (unit: "pages" | "time", month: number) => void;
}) {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const { t } = useTranslation(["journal", "statistics", "common"]);
  const format = useFormat();
  const { pagesRead, pagesPerDay, pagesPerMonth } = stats;
  const { timeListened, timePerDay, timePerMonth } = stats;
  const listening = listeningChart(timePerMonth);
  const hasRead = pagesRead > 0;
  if (!hasRead && !listening) return null;

  const mostRead = format.month(highest(pagesPerMonth), "long");
  const mostHeard = format.month(highest(timePerMonth), "long");
  return (
    <JournalSection
      title={t(
        hasRead && listening
          ? "figures.title"
          : hasRead
            ? "figures.reading"
            : "figures.listening",
      )}
    >
      {hasRead && (
        <View>
          <Figure
            symbol="book"
            value={pagesRead}
            write={format.number}
            words={t("figures.pagesRead", { count: pagesRead })}
            detail={
              perDayDisplay(pagesRead, pagesPerDay, 1) === "underOne"
                ? t("figures.pagesPerDayUnderOne", { month: mostRead })
                : t("figures.pagesPerDay", {
                    value: format.number(pagesPerDay),
                    month: mostRead,
                  })
            }
          />
          <MonthChart
            color={colors.chartRead}
            values={pagesPerMonth}
            topLabel={format.number(Math.max(...pagesPerMonth))}
            axisLabel={format.number}
            monthLabel={(month, name) =>
              t("statistics:charts.monthPages", {
                month: name,
                count: pagesPerMonth[month] ?? 0,
                value: format.number(pagesPerMonth[month] ?? 0),
              })
            }
            onSelectMonth={(month) => onSelectMonth("pages", month)}
          />
        </View>
      )}
      {listening && (
        <View style={hasRead && styles.second}>
          <Figure
            symbol="headphones"
            value={timeListened}
            write={format.length}
            words={t("figures.listened")}
            detail={
              perDayDisplay(timeListened, timePerDay, minuteMs) === "underOne"
                ? t("figures.timePerDayUnderOne", { month: mostHeard })
                : t("figures.timePerDay", {
                    value: format.length(timePerDay),
                    month: mostHeard,
                  })
            }
          />
          <MonthChart
            color={colors.chartHeard}
            values={listening.values}
            topLabel={format.length(Math.max(...timePerMonth))}
            axisLabel={(value) =>
              value === 0
                ? "0"
                : `${format.number(value)} ${t(
                    listening.unit === "hours"
                      ? "common:time.hoursUnit"
                      : "common:time.minutesUnit",
                  )}`
            }
            monthLabel={(month, name) =>
              t("statistics:charts.monthTime", {
                month: name,
                length: format.length(timePerMonth[month] ?? 0),
              })
            }
            onSelectMonth={(month) => onSelectMonth("time", month)}
          />
        </View>
      )}
    </JournalSection>
  );
}

/** Counts from the last number to the next one while the bars grow. */
function useCounted(target: number) {
  const still = useReducedMotion();
  const [shown, setShown] = useState(target);
  const last = useRef(target);
  useEffect(() => {
    const from = last.current;
    if (still || from === target) {
      last.current = target;
      setShown(target);
      return;
    }
    const startedAt = performance.now();
    const step = () => {
      const done = Math.min(
        1,
        (performance.now() - startedAt) / chartGrowth.duration,
      );
      last.current = Math.round(from + (target - from) * (1 - (1 - done) ** 3));
      setShown(last.current);
      if (done < 1) frame = requestAnimationFrame(step);
    };
    let frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, still]);
  return shown;
}

function Figure({
  symbol,
  value,
  write,
  words,
  detail,
}: {
  symbol: SymbolName;
  value: number;
  write: (value: number) => string;
  /** What follows the number. */
  words: string;
  detail: string;
}) {
  const styles = useThemed(themedStyles);
  const counted = useCounted(value);
  return (
    <View accessible accessibilityLabel={`${write(value)} ${words}, ${detail}`}>
      <View style={styles.figure}>
        <PlatformSymbol name={symbol} size={21} contain />
        <Text style={styles.words}>
          <Text style={styles.number}>{write(counted)}</Text> {words}
        </Text>
      </View>
      <Text style={styles.detail}>{detail}</Text>
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    second: { marginTop: 16 },
    figure: { flexDirection: "row", alignItems: "center", gap: 9 },
    words: { flex: 1, fontSize: 17, lineHeight: 34, color: colors.ink },
    number: {
      fontFamily: fonts.title,
      fontSize: 25,
      fontVariant: ["tabular-nums"],
    },
    detail: {
      fontSize: 15,
      lineHeight: 21,
      color: colors.inkMuted,
      fontVariant: ["tabular-nums"],
    },
  }),
);
