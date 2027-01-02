import {
  clock,
  linesByChapter,
  spokenLineAt,
  spokenLinePlace,
} from "@hootshelf/core";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import { useKeepAwake } from "expo-keep-awake";
import type { TFunction } from "i18next";
import {
  memo,
  type Ref,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import {
  AccessibilityInfo,
  type HostInstance,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { TranscriptLines } from "../../data/transcripts.ts";
import { fonts } from "../../theme.ts";
import { themed, useThemed } from "../../use-colors.ts";
import {
  jumpToMark,
  type PlayerSession,
  playPlayer,
} from "../player/player-session.ts";
import { RowButton } from "../shell/form-controls.tsx";
import { useScreenReader } from "../shell/screen-reader.ts";

type Row =
  | { kind: "title"; title: string }
  | { kind: "line"; index: number; start: number; text: string }
  | { kind: "end" };

/** Further away than this, the text jumps to the spoken line instead of running there. */
const scrollsUpToRows = 20;

/** The text's rows, and at which of them each line is. */
function rowsOf(
  { lines, until }: TranscriptLines,
  chapters: PlayerSession["line"]["chapters"],
  t: TFunction<["transcripts", "audiobooks"]>,
) {
  const rows: Row[] = [];
  const rowOfLine: number[] = [];
  for (const part of linesByChapter(lines, chapters)) {
    if (part.chapter !== null) {
      const title =
        chapters[part.chapter]?.title ||
        t("audiobooks:player.chapter", { number: part.chapter + 1 });
      rows.push({ kind: "title", title });
    }
    for (const [i, { start, text }] of part.lines.entries()) {
      rowOfLine.push(rows.length);
      rows.push({ kind: "line", index: part.first + i, start, text });
    }
  }
  if (until !== null) rows.push({ kind: "end" });
  return { rows, rowOfLine };
}

/**
 * The transcript of the audiobook in the player. The line being spoken is
 * marked and kept in view, until the person scrolls by hand and again after
 * the next move to another place.
 */
export function ReadAlong({
  session,
  transcript,
  height,
}: {
  session: PlayerSession;
  transcript: TranscriptLines;
  height: number;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["transcripts", "audiobooks"]);
  const { lines, until } = transcript;
  const { playing, moves } = session;
  const { chapters } = session.line;
  const { rows, rowOfLine } = useMemo(
    () => rowsOf(transcript, chapters, t),
    [transcript, chapters, t],
  );
  const isPastEnd = until !== null && session.time >= until;
  const current = isPastEnd ? -1 : spokenLineAt(lines, session.time);
  const place = isPastEnd
    ? rows.length - 1
    : (rowOfLine[Math.max(current, 0)] ?? 0);

  // Text that moves by itself would take the line away that is being read out.
  const screenReader = useScreenReader();
  const [scrolledAfterMove, setScrolledAfterMove] = useState<number | null>(
    null,
  );
  const follows = scrolledAfterMove !== moves && !screenReader;
  const list = useRef<FlashListRef<Row>>(null);
  const placeRow = useRef<HostInstance>(null);
  // Null until the text is first shown, which must not be animated: the rows are
  // not measured yet, and on Android the animation outlasts the list's own
  // correction and ends where the line was thought to be.
  const shownPlace = useRef<number | null>(null);
  const showPlace = useCallback(async (row: number) => {
    const isFar =
      shownPlace.current === null ||
      Math.abs(row - shownPlace.current) > scrollsUpToRows;
    shownPlace.current = row;
    if (!list.current) return;
    // A line taller than the text's area, in large type, shows from its first word on.
    const isTall =
      (list.current.getLayout(row)?.height ?? 0) >
      list.current.getWindowSize().height;
    await list.current.scrollToIndex({
      index: row,
      viewPosition: isTall ? 0 : spokenLinePlace,
      animated: !isFar,
    });
  }, []);
  useEffect(() => {
    if (follows) void showPlace(place);
  }, [follows, place, showPlace]);

  const playLine = useCallback((start: number) => {
    playPlayer();
    jumpToMark(start, 0);
  }, []);

  return (
    <View style={[styles.card, { height }]}>
      {playing && <ScreenStaysOn />}
      <View style={styles.lines}>
        <FlashList
          ref={list}
          data={rows}
          extraData={isPastEnd ? "end" : current}
          initialScrollIndex={place}
          initialScrollIndexParams={{ viewOffset: -spokenLinePlace * height }}
          keyExtractor={(_, index) => String(index)}
          getItemType={(row) => row.kind}
          renderItem={({ item, index }) =>
            item.kind === "line" ? (
              <LineRow
                ref={index === place ? placeRow : undefined}
                text={item.text}
                start={item.start}
                isCurrent={item.index === current}
                onPlay={playLine}
              />
            ) : item.kind === "title" ? (
              <Text accessibilityRole="header" style={styles.chapter}>
                {item.title}
              </Text>
            ) : (
              <Text
                ref={index === place ? placeRow : undefined}
                style={styles.end}
              >
                {t("readAlong.end")}
              </Text>
            )
          }
          // A line that is added at the end must not move the text.
          maintainVisibleContentPosition={{ disabled: true }}
          contentContainerStyle={styles.content}
          nestedScrollEnabled
          scrollsToTop={false}
          onScrollBeginDrag={() => setScrolledAfterMove(moves)}
        />
        {!follows && (
          <View style={styles.back} pointerEvents="box-none">
            <RowButton
              primary
              label={t("readAlong.back")}
              onPress={async () => {
                setScrolledAfterMove(null);
                await showPlace(place);
                // A screen reader would stay on this button.
                if (screenReader && placeRow.current) {
                  AccessibilityInfo.sendAccessibilityEvent(
                    placeRow.current,
                    "focus",
                  );
                }
              }}
            />
          </View>
        )}
      </View>
    </View>
  );
}

/** Nobody touches the phone while reading along. */
function ScreenStaysOn() {
  useKeepAwake();
  return null;
}

const LineRow = memo(function LineRow({
  ref,
  text,
  start,
  isCurrent,
  onPlay,
}: {
  ref: Ref<HostInstance> | undefined;
  text: string;
  start: number;
  isCurrent: boolean;
  onPlay: (start: number) => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("transcripts");
  return (
    <Pressable
      ref={ref}
      accessibilityRole="button"
      accessibilityHint={t("playFrom", { time: clock(start) })}
      accessibilityState={{ selected: isCurrent }}
      onPress={() => onPlay(start)}
      style={({ pressed }) => [
        styles.line,
        isCurrent && styles.current,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.lineText, isCurrent && styles.currentText]}>
        {text}
      </Text>
    </Pressable>
  );
});

const themedStyles = themed((colors) =>
  StyleSheet.create({
    card: {
      alignSelf: "stretch",
      overflow: "hidden",
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.surface,
    },
    lines: { flex: 1, paddingHorizontal: 6 },
    // Room below the last line for "Back to the current line".
    content: { paddingTop: 6, paddingBottom: 64 },
    chapter: {
      fontFamily: fonts.title,
      fontSize: 17,
      lineHeight: 23,
      paddingHorizontal: 15,
      paddingTop: 16,
      paddingBottom: 8,
      color: colors.ink,
    },
    line: {
      minHeight: 44,
      justifyContent: "center",
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderLeftWidth: 3,
      borderLeftColor: "transparent",
      borderRadius: 8,
    },
    current: {
      borderLeftColor: colors.accent,
      backgroundColor: colors.accentTint,
    },
    pressed: { opacity: 0.6 },
    lineText: {
      fontFamily: fonts.passage,
      fontSize: 17,
      lineHeight: 25,
      color: colors.inkNav,
    },
    currentText: { fontFamily: fonts.title, color: colors.ink },
    end: {
      marginHorizontal: 12,
      marginTop: 12,
      paddingTop: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderColor: colors.control,
      fontSize: 14,
      lineHeight: 20,
      textAlign: "center",
      color: colors.inkMuted,
    },
    back: {
      position: "absolute",
      bottom: 10,
      left: 0,
      right: 0,
      alignItems: "center",
    },
  }),
);
