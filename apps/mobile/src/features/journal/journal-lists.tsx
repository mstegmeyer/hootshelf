import { clock, excerpt, markPlace } from "@hootshelf/core";
import { router } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { latestHighlights } from "../../data/marks.ts";
import { listAbandoned, type ReadingItem } from "../../data/reading.ts";
import { useFormat } from "../../format.ts";
import { fonts } from "../../theme.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { BookCover } from "../books/book-cover.tsx";
import { useTints } from "../marks/swatches.tsx";
import { useIsCleared } from "../reading/clear-status.ts";
import { useStartReadThrough } from "../reading/start-bar.tsx";
import { CoverLink } from "../shell/cover-link.tsx";
import { RowButton, TextButton } from "../shell/form-controls.tsx";
import { SegmentedControl } from "../shell/segmented-control.tsx";
import { useSyncState } from "../sync/refresh.ts";
import { useWaitingIds, WaitingMark } from "../sync/waiting-mark.tsx";
import { FinishedShelves } from "./finished-shelves.tsx";

type List = "finished" | "stopped" | "highlights";
const highlightsShown = 20;

/**
 * What somebody finished in the year, what they stopped reading, and one's own
 * latest highlights. The phone has no highlights of others but those they
 * share, which the book's page shows.
 */
export function JournalLists({
  userId,
  year,
  isSelf,
}: {
  userId: string;
  year: number;
  isSelf: boolean;
}) {
  const { t } = useTranslation("journal");
  const [chosen, setChosen] = useState<List>("finished");
  const { highlights: known } = useSyncState();
  const highlights = useLocalData((db) =>
    isSelf && known ? latestHighlights(db, highlightsShown) : [],
  );
  const lists: List[] = [
    "finished",
    "stopped",
    ...(highlights.length > 0 ? (["highlights"] as const) : []),
  ];
  const shown = lists.includes(chosen) ? chosen : "finished";
  return (
    <View style={shapes.lists}>
      <SegmentedControl
        label={t("lists.label")}
        value={shown}
        options={lists.map((value) => ({ value, label: t(`lists.${value}`) }))}
        onChange={setChosen}
      />
      {shown === "finished" && <FinishedShelves userId={userId} year={year} />}
      {shown === "stopped" && (
        <StoppedBooks userId={userId} year={year} isSelf={isSelf} />
      )}
      {shown === "highlights" && (
        <View>
          {highlights.map((highlight, index) => (
            <HighlightRow
              key={highlight.mark.id}
              highlight={highlight}
              isFirst={index === 0}
            />
          ))}
        </View>
      )}
    </View>
  );
}

const stoppedAtFirst = 5;
const stoppedMore = 20;

/** Every book somebody stopped reading in any year, the latest first. */
function StoppedBooks({
  userId,
  year,
  isSelf,
}: {
  userId: string;
  year: number;
  isSelf: boolean;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("journal");
  const [count, setCount] = useState(stoppedAtFirst);
  const isCleared = useIsCleared();
  // The household's activity shows nobody else's without a day either.
  const stopped = useLocalData((db) => listAbandoned(db, userId)).items.filter(
    ({ id, endedOn }) =>
      (isSelf || endedOn !== null) && !isCleared({ id, status: "abandoned" }),
  );
  const waiting = useWaitingIds().readings;
  const more = Math.min(stoppedMore, stopped.length - count);
  if (stopped.length === 0) {
    return <Text style={styles.empty}>{t("lists.nothingStopped")}</Text>;
  }
  return (
    <View>
      {stopped.slice(0, count).map((item, index) => (
        <StoppedRow
          key={item.id}
          item={item}
          year={year}
          isSelf={isSelf}
          isFirst={index === 0}
          waiting={waiting.has(item.id)}
        />
      ))}
      {more > 0 && (
        <View style={styles.more}>
          <TextButton
            label={t("lists.more", { count: more })}
            onPress={() => setCount(count + stoppedMore)}
          />
        </View>
      )}
    </View>
  );
}

function StoppedRow({
  item,
  year,
  isSelf,
  isFirst,
  waiting,
}: {
  item: ReadingItem;
  year: number;
  isSelf: boolean;
  isFirst: boolean;
  waiting: boolean;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["journal", "reading"]);
  const format = useFormat();
  const startReading = useStartReadThrough();
  const { book, endedOn, page, time } = item;

  const stoppedIn =
    endedOn &&
    t("lists.stoppedIn", {
      month: endedOn.startsWith(`${year}-`)
        ? format.month(Number(endedOn.slice(5, 7)) - 1, "long")
        : format.monthYear(endedOn),
    });
  // How far somebody else got is told nowhere else either.
  const howFar = () => {
    if (!isSelf) return null;
    if (time !== null) {
      return stoppedIn ? t("lists.atTime", { time: clock(time) }) : clock(time);
    }
    if (page === null) return null;
    return stoppedIn
      ? t("lists.onPage", { page: format.number(page) })
      : t("reading:page", { page: format.number(page) });
  };
  const lines = [
    book.authors.join(", "),
    [stoppedIn, howFar()].filter(Boolean).join(", "),
  ].filter((line) => line !== "");

  return (
    <View style={[styles.row, !isFirst && styles.line]}>
      <CoverLink
        tab="journal"
        bookId={book.id}
        accessibilityLabel={[book.title, ...lines].join(", ")}
        style={styles.book}
        pressedStyle={styles.pressed}
      >
        {(source) => (
          <>
            {source(
              <BookCover
                id={book.id}
                title={book.title}
                authors={book.authors}
                thumbnailUrl={book.thumbnailUrl}
                size="spine"
                width={48}
              />,
            )}
            <View style={styles.texts}>
              <Text style={styles.title}>{book.title}</Text>
              {lines.map((line) => (
                <Text key={line} style={styles.text}>
                  {line}
                </Text>
              ))}
            </View>
          </>
        )}
      </CoverLink>
      {waiting && <WaitingMark />}
      {isSelf && (
        <View style={styles.action}>
          <RowButton
            label={t("reading:abandoned.pickUp")}
            accessibilityLabel={`${t("reading:abandoned.pickUp")}, ${book.title}`}
            onPress={() => startReading(book.id)}
          />
        </View>
      )}
    </View>
  );
}

function HighlightRow({
  highlight: { mark, book },
  isFirst,
}: {
  highlight: ReturnType<typeof latestHighlights>[number];
  isFirst: boolean;
}) {
  const styles = useThemed(themedStyles);
  const tints = useTints();
  const place = markPlace(mark);
  const isText = place?.format === "epub";
  const passage = isText ? excerpt(place.text.highlight ?? "") : "";
  const from = [book.title, isText && place.title].filter(Boolean).join(", ");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[passage, from].filter(Boolean).join(", ")}
      onPress={() =>
        router.push({ pathname: "/book-marks", params: { bookId: book.id } })
      }
      style={({ pressed }) => [
        styles.highlight,
        !isFirst && styles.line,
        pressed && styles.pressed,
      ]}
    >
      <BookCover
        id={book.id}
        title={book.title}
        authors={book.authors}
        thumbnailUrl={book.thumbnailUrl}
        size="spine"
        width={40}
      />
      <View style={styles.texts}>
        {passage !== "" && (
          <Text
            style={[
              styles.passage,
              mark.colour && { borderLeftColor: tints[mark.colour] },
            ]}
            numberOfLines={4}
          >
            {passage}
          </Text>
        )}
        <Text style={styles.text}>{from}</Text>
      </View>
    </Pressable>
  );
}

const shapes = StyleSheet.create({ lists: { gap: 16 } });

const themedStyles = themed((colors) =>
  StyleSheet.create({
    empty: { fontSize: 15, lineHeight: 22, color: colors.inkMuted },
    row: { gap: 8, paddingVertical: 11 },
    line: { borderTopWidth: 1, borderTopColor: colors.border },
    book: { flexDirection: "row", alignItems: "center", gap: 14 },
    pressed: { opacity: 0.7 },
    texts: { flex: 1, gap: 2 },
    title: {
      fontSize: 16,
      lineHeight: 21,
      fontWeight: "600",
      color: colors.ink,
    },
    text: {
      fontSize: 15,
      lineHeight: 20,
      fontVariant: ["tabular-nums"],
      color: colors.inkMuted,
    },
    action: { alignItems: "flex-start" },
    more: { alignItems: "flex-start" },
    highlight: { flexDirection: "row", gap: 14, paddingVertical: 11 },
    passage: {
      paddingLeft: 10,
      borderLeftWidth: 4,
      borderLeftColor: colors.border,
      fontFamily: fonts.passage,
      fontSize: 16,
      lineHeight: 23,
      color: colors.ink,
    },
  }),
);
