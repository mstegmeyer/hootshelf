import { router, Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { chapterAt, pageAt } from "../../data/pages.ts";
import { useFormat } from "../../format.ts";
import { fonts } from "../../theme.ts";
import { useReaderLook } from "./palette.ts";
import {
  jumpInReader,
  updateReaderSession,
  useReaderSession,
} from "./reader-session.ts";

const rowHeight = 52;

export function ContentsSheet() {
  const { t } = useTranslation("reader");
  const { number } = useFormat();
  const { palette } = useReaderLook();
  const session = useReaderSession();
  if (!session) return null;
  const { chapters, place, pageCount } = session;
  const current = place ? chapterAt(chapters, place.fraction) : null;

  return (
    <View
      collapsable={false}
      style={[styles.sheet, { backgroundColor: palette.sheet }]}
    >
      <Stack.Screen
        options={{ contentStyle: { backgroundColor: palette.sheet } }}
      />
      <Text style={[styles.heading, { color: palette.ink }]}>
        {t("contents")}
      </Text>
      <FlatList
        data={chapters}
        keyExtractor={(_, index) => String(index)}
        getItemLayout={(_, index) => ({
          length: rowHeight,
          offset: rowHeight * index,
          index,
        })}
        initialScrollIndex={Math.max(0, (current ?? 0) - 3)}
        ItemSeparatorComponent={() => (
          <View style={[styles.separator, { backgroundColor: palette.line }]} />
        )}
        renderItem={({ item, index }) => {
          const isCurrent = index === current;
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: isCurrent }}
              onPress={() => {
                jumpInReader({ href: item.href });
                updateReaderSession({ controlsShown: false });
                router.back();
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
