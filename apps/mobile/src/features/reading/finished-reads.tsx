import { toIsoDate } from "@hootshelf/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { listFinished } from "../../data/reading.ts";
import { statistics } from "../../data/statistics.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { Rows, Section } from "../books/section.tsx";
import { Pill } from "../library/pill.tsx";
import { useSession } from "../session/session.ts";
import { useWaitingIds } from "../sync/waiting-mark.tsx";
import { useIsCleared } from "./clear-status.ts";
import { ReadRow } from "./read-row.tsx";

const collapsedRows = 6;

export function FinishedReads() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["reading", "books"]);
  const format = useFormat();
  const userId = useSession().user?.id ?? "";
  const today = new Date();
  const todayIso = toIsoDate(today);
  const thisYear = today.getFullYear();
  const [year, setYear] = useState<number | "undated">(thisYear);
  const [expanded, setExpanded] = useState(false);
  const knownYears =
    useLocalData((db) => statistics(db, userId, thisYear, todayIso))?.years ??
    [];
  const isCleared = useIsCleared();
  const { items: listed, total } = useLocalData((db) =>
    listFinished(db, userId, year),
  );
  const items = listed.filter(({ id }) => !isCleared({ id, status: "read" }));
  const waiting = useWaitingIds().readings;
  const years = [...new Set([thisYear, year, ...knownYears])]
    .filter((y) => y !== "undated")
    .sort((a, b) => Number(b) - Number(a));

  const choose = (value: number | "undated") => {
    setYear(value);
    setExpanded(false);
  };

  return (
    <Section title={t("finished.title")}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityLabel={t("finished.year")}
        style={styles.pillsScroll}
        contentContainerStyle={styles.pills}
      >
        {years.map((value) => (
          <Pill
            key={value}
            role="radio"
            label={String(value)}
            pressed={year === value}
            onPress={() => choose(value)}
          />
        ))}
        <Pill
          role="radio"
          label={t("finished.undated")}
          pressed={year === "undated"}
          onPress={() => choose("undated")}
        />
      </ScrollView>
      {items.length === 0 ? (
        <Text style={styles.empty}>
          {year === "undated"
            ? t("finished.emptyUndated")
            : t("finished.empty", { year })}
        </Text>
      ) : (
        <>
          <Rows>
            {(expanded ? items : items.slice(0, collapsedRows)).map(
              (item, index) => (
                <ReadRow
                  key={item.id}
                  item={item}
                  first={index === 0}
                  waiting={waiting.has(item.id)}
                  meta={[
                    item.endedOn
                      ? format.day(item.endedOn)
                      : t("finished.dateUnknown"),
                    item.book.pageCount &&
                      t("books:page.pages", { count: item.book.pageCount }),
                    item.inLibrary
                      ? t("finished.inLibrary")
                      : item.borrowedFrom
                        ? t("borrowedFrom", { name: item.borrowedFrom })
                        : t("notInLibrary"),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                />
              ),
            )}
          </Rows>
          {total > collapsedRows && (
            <View style={styles.showing}>
              {!expanded && (
                <Text style={styles.count}>
                  {t("finished.showing", { shown: collapsedRows, total })} ·
                </Text>
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded }}
                onPress={() => setExpanded(!expanded)}
                style={styles.toggle}
              >
                <Text style={styles.toggleText}>
                  {expanded ? t("showLess") : t("showAll")}
                </Text>
              </Pressable>
            </View>
          )}
        </>
      )}
    </Section>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    pillsScroll: { marginHorizontal: -16 },
    pills: { paddingHorizontal: 16, gap: 8 },
    empty: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    showing: { flexDirection: "row", alignItems: "center", gap: 6 },
    count: { fontSize: 13, lineHeight: 20, color: colors.inkMuted },
    toggle: { minHeight: 44, justifyContent: "center" },
    toggleText: { fontSize: 13, fontWeight: "600", color: colors.accent },
  }),
);
