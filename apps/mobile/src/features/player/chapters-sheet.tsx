import { chapterAt, clock } from "@hootshelf/core";
import { router, useIsFocused } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fonts } from "../../theme.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { MarkList, NoMarks } from "../marks/mark-list.tsx";
import { useNotice } from "../marks/notice.ts";
import { RemovedLine } from "../marks/removed-line.tsx";
import { draftOf, saveMark, useMarks } from "../marks/use-marks.ts";
import { SegmentedControl } from "../shell/segmented-control.tsx";
import { useSheetSides } from "../shell/side-space.tsx";
import { useSyncState } from "../sync/refresh.ts";
import { jumpToMark, seekTo, usePlayerSession } from "./player-session.ts";

const rowHeight = 52;

export function ChaptersSheet() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["audiobooks", "marks"]);
  const { bottom } = useSafeAreaInsets();
  const sides = useSheetSides();
  const session = usePlayerSession();
  const offered = useSyncState().marks;
  const colors = useColors();
  const marks = useMarks(session?.bookId ?? "").filter(
    (mark) => mark.format === "audio",
  );
  const [chosen, setChosen] = useState<"chapters" | "bookmarks">("chapters");
  const { notice, show } = useNotice();
  const focused = useIsFocused();
  useEffect(() => {
    if (!session && focused) router.back();
  }, [session, focused]);
  if (!session) return null;
  const { chapters } = session.line;
  const current = chapterAt(session.line, session.time).index;
  const tabs = offered && chapters.length > 0;
  // Without chapters there are only bookmarks to show.
  const tab = !offered ? "chapters" : tabs ? chosen : "bookmarks";
  const listColors = {
    ink: colors.ink,
    muted: colors.inkMuted,
    line: colors.border,
  };

  return (
    <View collapsable={false} style={[styles.sheet, sides]}>
      {!tabs && (
        <Text style={styles.heading}>
          {tab === "chapters" ? t("player.chapters") : t("marks:bookmarks")}
        </Text>
      )}
      {tabs && (
        <View style={styles.tabs}>
          <SegmentedControl
            label={t("player.chapters")}
            options={[
              { value: "chapters", label: t("player.chapters") },
              { value: "bookmarks", label: t("marks:bookmarks") },
            ]}
            value={tab}
            onChange={setChosen}
          />
        </View>
      )}
      {/* Above the list: its foot is below the screen at half height. */}
      {notice && (
        <RemovedLine notice={notice} ink={colors.ink} accent={colors.accent} />
      )}
      {tab === "bookmarks" ? (
        <ScrollView contentContainerStyle={{ paddingBottom: bottom }}>
          {marks.length === 0 ? (
            <NoMarks text={t("marks:emptyListening")} colors={listColors} />
          ) : (
            <MarkList
              marks={marks}
              pageCount={null}
              colors={listColors}
              onJump={(mark) => () => {
                jumpToMark(mark.time ?? 0);
                router.back();
              }}
              onRemoved={(mark) =>
                show(t("marks:removed"), {
                  label: t("marks:undo"),
                  onPress: () => saveMark(draftOf(mark)),
                })
              }
            />
          )}
        </ScrollView>
      ) : (
        <FlatList
          data={chapters}
          contentContainerStyle={{ paddingBottom: bottom }}
          keyExtractor={(chapter) => String(chapter.position)}
          getItemLayout={(_, index) => ({
            length: rowHeight,
            offset: rowHeight * index,
            index,
          })}
          initialScrollIndex={Math.max(0, current - 3)}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          renderItem={({ item, index }) => {
            const isCurrent = index === current;
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: isCurrent }}
                onPress={() => {
                  seekTo(item.start);
                  router.back();
                }}
                style={styles.row}
              >
                <Text
                  numberOfLines={2}
                  style={[styles.title, isCurrent && styles.current]}
                >
                  {item.title || t("player.chapter", { number: index + 1 })}
                </Text>
                <Text style={styles.start}>{clock(item.start)}</Text>
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    sheet: { flex: 1, paddingTop: 12 },
    heading: {
      fontFamily: fonts.title,
      fontSize: 20,
      lineHeight: 26,
      paddingHorizontal: 20,
      paddingBottom: 8,
      color: colors.ink,
    },
    tabs: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 8 },
    row: {
      height: rowHeight,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingHorizontal: 20,
    },
    title: { flex: 1, fontSize: 16, lineHeight: 21, color: colors.ink },
    current: { fontWeight: "700", color: colors.accent },
    start: {
      fontSize: 13,
      color: colors.inkMuted,
      fontVariant: ["tabular-nums"],
    },
    separator: { height: 1, marginLeft: 20, backgroundColor: colors.border },
  }),
);
