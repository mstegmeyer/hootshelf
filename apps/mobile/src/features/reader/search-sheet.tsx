import { router, Stack } from "expo-router";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { hitChapter, pageAt, percentAt } from "../../data/pages.ts";
import { useFormat } from "../../format.ts";
import { useSheetSides } from "../shell/side-space.tsx";
import type { Hit } from "./engine-types.ts";
import { useReaderLook } from "./look.ts";
import {
  hideReaderControls,
  moreSearchResults,
  searchInReader,
  showHit,
  useReaderSession,
} from "./reader-session.ts";
import { resultCount } from "./search-store.ts";

const beforeLength = 60;
const afterLength = 120;
const screenfulOfHits = 8;

function contextBefore(text: string): string {
  return text.length > beforeLength ? `…${text.slice(-beforeLength)}` : text;
}

export function SearchSheet() {
  const { t } = useTranslation("reader");
  const { number } = useFormat();
  const { palette, theme } = useReaderLook();
  const { bottom } = useSafeAreaInsets();
  const sides = useSheetSides();
  const session = useReaderSession();
  const pending = session?.search;
  useEffect(() => {
    if (pending?.more && !pending.busy && pending.hits.length < screenfulOfHits)
      void moreSearchResults();
  }, [pending]);
  if (!session) return null;
  const { chapters, pageCount, search } = session;

  const where = (hit: Hit): string => {
    const chapter = hitChapter(hit.chapter, chapters, hit.fraction);
    const position =
      hit.fraction === null
        ? null
        : pageCount === null
          ? t("percent", { percent: number(percentAt(hit.fraction)) })
          : t("hitPage", { page: number(pageAt(hit.fraction, pageCount)) });
    return [chapter, position].filter(Boolean).join(" · ");
  };

  const count = search ? resultCount(search) : null;
  const answered = search !== null && (!search.busy || search.hits.length > 0);

  return (
    <View
      collapsable={false}
      style={[styles.sheet, sides, { backgroundColor: palette.sheet }]}
    >
      <Stack.Screen
        options={{ contentStyle: { backgroundColor: palette.sheet } }}
      />
      <TextInput
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus
        clearButtonMode="while-editing"
        defaultValue={search?.query}
        keyboardAppearance={theme === "dark" ? "dark" : "light"}
        onChangeText={(text) => {
          if (!text.trim()) void searchInReader("");
        }}
        onSubmitEditing={({ nativeEvent }) =>
          void searchInReader(nativeEvent.text)
        }
        placeholder={t("searchPlaceholder")}
        placeholderTextColor={palette.muted}
        returnKeyType="search"
        style={[
          styles.field,
          { backgroundColor: palette.page, color: palette.ink },
        ]}
      />
      {search && !search.supported ? (
        <Text style={[styles.note, { color: palette.muted }]}>
          {t("searchUnsupported")}
        </Text>
      ) : answered && search.hits.length === 0 ? (
        <Text style={[styles.note, { color: palette.muted }]}>
          {t("noResults")}
        </Text>
      ) : answered ? (
        count !== null && (
          <Text style={[styles.note, { color: palette.muted }]}>
            {t("results", { count, formatted: number(count) })}
          </Text>
        )
      ) : search ? (
        <ActivityIndicator style={styles.busy} color={palette.muted} />
      ) : null}
      <FlatList
        data={search?.hits ?? []}
        contentContainerStyle={{ paddingBottom: bottom }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        keyExtractor={(hit, index) => `${index}${hit.locator}`}
        onEndReached={() => void moreSearchResults()}
        ItemSeparatorComponent={() => (
          <View style={[styles.separator, { backgroundColor: palette.line }]} />
        )}
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              showHit(item.locator);
              hideReaderControls();
              router.back();
            }}
            style={styles.hit}
          >
            <Text
              numberOfLines={1}
              style={[styles.where, { color: palette.muted }]}
            >
              {where(item)}
            </Text>
            <Text
              numberOfLines={3}
              style={[styles.context, { color: palette.ink }]}
            >
              {contextBefore(item.before)}
              <Text style={{ backgroundColor: palette.tint }}>
                {item.match}
              </Text>
              {item.after.slice(0, afterLength)}
            </Text>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  field: {
    height: 40,
    borderRadius: 10,
    marginHorizontal: 20,
    marginTop: 24,
    paddingHorizontal: 12,
    fontSize: 16,
  },
  note: {
    fontSize: 13,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
  },
  busy: { marginTop: 24 },
  hit: { paddingHorizontal: 20, paddingVertical: 12, gap: 4 },
  where: { fontSize: 13 },
  context: { fontSize: 15 },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: 20 },
});
