import { searchStatus } from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FlatList, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFormat } from "../../format.ts";
import { fonts } from "../../theme.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLibraryQuery } from "../library/library-query.ts";
import { useErrorMessage } from "../server/call.ts";
import { AlertText, useAnnounce } from "../shell/announce.tsx";
import { TextButton } from "../shell/form-controls.tsx";
import { readableColumn } from "../shell/layout.ts";
import { SearchField } from "../shell/search-field.tsx";
import { useSheetSides } from "../shell/side-space.tsx";
import { LineHitRow } from "./line-hits.tsx";
import { linesQuery } from "./queries.ts";

const limit = 100;
const typingPauseMs = 300;

/** Searches the transcripts of one audiobook (`fileId`), or of the Library with its filters. */
export function SearchLinesSheet() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["transcripts", "reader", "common"]);
  const format = useFormat();
  const errorMessage = useErrorMessage();
  const { bottom } = useSafeAreaInsets();
  const sides = useSheetSides();
  const {
    fileId,
    q = "",
    overPlayer,
  } = useLocalSearchParams<{
    fileId?: string;
    q?: string;
    overPlayer?: string;
  }>();
  const { q: _q, sort: _sort, ...filters } = useLibraryQuery();
  const [asked, setAsked] = useState(q);
  const typing = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(typing.current), []);

  const { data, error, isPlaceholderData, refetch } = useQuery(
    linesQuery(asked, limit, fileId ? { fileId } : filters),
  );
  const answer = data && { count: data.items.length, stale: isPlaceholderData };
  const status = error ? null : searchStatus(asked, answer, limit);
  const found = t("reader:results", {
    count: answer?.count ?? 0,
    formatted: format.number(answer?.count ?? 0),
  });
  const message = () => {
    switch (status) {
      case "typeMore":
        return t("typeMore");
      case "searching":
        return t("reader:searching");
      case "nothing":
        return t("nothing");
      case "tooMany":
        return t("tooMany", { formatted: format.number(limit) });
      default:
        return null;
    }
  };
  const note = message();
  // Those who see the hits need no number of them.
  useAnnounce(note ?? (status === "found" && found));

  return (
    <View collapsable={false} style={[styles.sheet, sides]}>
      <View style={[styles.head, readableColumn]}>
        <Text accessibilityRole="header" style={styles.heading}>
          {fileId ? t("search") : t("searchAll")}
        </Text>
        <SearchField
          label={t("searchField")}
          // With words from the Library, the hits come first, not the keyboard.
          autoFocus={!q}
          defaultValue={q}
          onChangeText={(text) => {
            clearTimeout(typing.current);
            typing.current = setTimeout(() => setAsked(text), typingPauseMs);
          }}
        />
      </View>
      <FlatList
        // While the words are too short, the answer is still an earlier one.
        data={status === "typeMore" || error ? [] : data?.items}
        keyExtractor={(hit) => `${hit.fileId} ${hit.start} ${hit.text}`}
        renderItem={({ item }) => (
          <LineHitRow
            hit={item}
            inOneBook={fileId !== undefined}
            onPlaying={() => {
              router.back();
              if (!overPlayer) router.push("/player");
            }}
          />
        )}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListHeaderComponent={
          error ? (
            <View style={styles.error}>
              <AlertText style={styles.note}>{errorMessage(error)}</AlertText>
              <TextButton
                label={t("common:errors.retry")}
                onPress={() => void refetch()}
              />
            </View>
          ) : note ? (
            <Text style={styles.note}>{note}</Text>
          ) : undefined
        }
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={[
          styles.hits,
          readableColumn,
          { paddingBottom: bottom + 16 },
        ]}
      />
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    sheet: { flex: 1, paddingTop: 24 },
    head: { paddingHorizontal: 20, gap: 12, paddingBottom: 8 },
    heading: {
      fontFamily: fonts.title,
      fontSize: 20,
      lineHeight: 26,
      color: colors.ink,
    },
    hits: { paddingHorizontal: 20 },
    note: {
      paddingVertical: 8,
      fontSize: 14,
      lineHeight: 20,
      color: colors.inkMuted,
    },
    error: { alignItems: "flex-start" },
    separator: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
    },
  }),
);
