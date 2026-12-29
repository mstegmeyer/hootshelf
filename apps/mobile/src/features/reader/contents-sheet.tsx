import { router, Stack } from "expo-router";
import { useState } from "react";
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
import type { Mark } from "../../data/marks.ts";
import { chapterOnPage, pageAt } from "../../data/pages.ts";
import { useFormat } from "../../format.ts";
import { fonts } from "../../theme.ts";
import { MarkList, NoMarks } from "../marks/mark-list.tsx";
import { useNotice } from "../marks/notice.ts";
import { RemovedLine } from "../marks/removed-line.tsx";
import { draftOf, saveMark, useMarks } from "../marks/use-marks.ts";
import { SegmentedControl } from "../shell/segmented-control.tsx";
import { useSheetSides } from "../shell/side-space.tsx";
import { useServerReachable, useSyncState } from "../sync/refresh.ts";
import { useReaderLook } from "./look.ts";
import {
  hideReaderControls,
  jumpInReader,
  useReaderSession,
} from "./reader-session.ts";

const rowHeight = 52;

export function ContentsSheet() {
  const { t } = useTranslation(["reader", "marks"]);
  const { number } = useFormat();
  const { palette } = useReaderLook();
  const { bottom } = useSafeAreaInsets();
  const sides = useSheetSides();
  const session = useReaderSession();
  const offered = useSyncState().marks;
  const all = useMarks(session?.bookId ?? "");
  const [chosen, setChosen] = useState<"contents" | "bookmarks">("contents");
  const { notice, show } = useNotice();
  const reachable = useServerReachable();
  const [removed, setRemoved] = useState("");
  const onRemoved = (mark: Mark) => {
    const message =
      mark.kind !== "highlight"
        ? t("marks:removed")
        : !reachable && mark.shared
          ? t("marks:highlightRemovedOffline")
          : t("marks:highlightRemoved");
    setRemoved(message);
    show(message, {
      label: t("marks:undo"),
      onPress: () => saveMark(draftOf(mark)),
    });
  };
  if (!session) return null;
  const { chapters, place, shown, pageCount } = session;
  const current = place ? chapterOnPage(chapters, place, shown) : null;
  // A PDF's locator is a page number; an EPUB's is Readium's.
  const format = place && /^\d+$/.test(place.locator) ? "pdf" : "epub";
  const marks = all.filter((mark) => mark.format === format);
  // A PDF without an outline has nothing but bookmarks to show.
  const tabs = offered && chapters.length > 0;
  const tab = !offered ? "contents" : tabs ? chosen : "bookmarks";
  const colors = {
    ink: palette.ink,
    muted: palette.muted,
    line: palette.line,
  };
  const leave = () => {
    hideReaderControls();
    router.back();
  };

  return (
    <View
      collapsable={false}
      style={[styles.sheet, sides, { backgroundColor: palette.sheet }]}
    >
      <Stack.Screen
        options={{ contentStyle: { backgroundColor: palette.sheet } }}
      />
      {!tabs && (
        <Text style={[styles.heading, { color: palette.ink }]}>
          {tab === "contents" ? t("contents") : t("marks:saved")}
        </Text>
      )}
      {tabs && (
        <View style={styles.tabs}>
          <SegmentedControl
            label={t("contents")}
            options={[
              { value: "contents", label: t("contents") },
              { value: "bookmarks", label: t("marks:saved") },
            ]}
            value={tab}
            onChange={setChosen}
            dark={palette.statusBar === "light"}
          />
        </View>
      )}
      {/* Above the list: its foot is below the screen at half height. */}
      {notice && (
        <RemovedLine
          notice={notice}
          message={removed}
          ink={palette.ink}
          accent={palette.accent}
        />
      )}
      {tab === "bookmarks" ? (
        <ScrollView contentContainerStyle={{ paddingBottom: bottom }}>
          {marks.length === 0 ? (
            <NoMarks text={t("marks:emptyReading")} colors={colors} />
          ) : (
            <MarkList
              marks={marks}
              pageCount={pageCount}
              colors={colors}
              onJump={(mark) => () => {
                jumpInReader({ locator: mark.locator });
                leave();
              }}
              onRemoved={onRemoved}
            />
          )}
        </ScrollView>
      ) : (
        <FlatList
          data={chapters}
          contentContainerStyle={{ paddingBottom: bottom }}
          keyExtractor={(_, index) => String(index)}
          getItemLayout={(_, index) => ({
            length: rowHeight,
            offset: rowHeight * index,
            index,
          })}
          initialScrollIndex={Math.max(0, (current ?? 0) - 3)}
          ItemSeparatorComponent={() => (
            <View
              style={[styles.separator, { backgroundColor: palette.line }]}
            />
          )}
          renderItem={({ item, index }) => {
            const isCurrent = index === current;
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: isCurrent }}
                onPress={() => {
                  jumpInReader({ href: item.href });
                  leave();
                }}
                style={[styles.row, { paddingLeft: 20 + item.depth * 16 }]}
              >
                <Text
                  numberOfLines={2}
                  style={[
                    styles.title,
                    { color: isCurrent ? palette.accent : palette.ink },
                    isCurrent && styles.current,
                  ]}
                >
                  {item.title}
                </Text>
                {item.fraction !== null && pageCount !== null && (
                  <Text style={[styles.page, { color: palette.muted }]}>
                    {number(pageAt(item.fraction, pageCount))}
                  </Text>
                )}
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  heading: {
    fontFamily: fonts.title,
    fontSize: 20,
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 12,
  },
  tabs: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 8 },
  row: {
    height: rowHeight,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingRight: 20,
  },
  title: { flex: 1, fontSize: 16 },
  current: { fontWeight: "600" },
  page: { fontSize: 16, fontVariant: ["tabular-nums"] },
  separator: { height: StyleSheet.hairlineWidth },
});
