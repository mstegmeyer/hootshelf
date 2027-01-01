import { chapterAt, clock, hitLeadMs } from "@hootshelf/core";
import { FlashList } from "@shopify/flash-list";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type HostInstance,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { TranscriptLines } from "../../data/transcripts.ts";
import { useFormat } from "../../format.ts";
import { fonts } from "../../theme.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { playFrom } from "../player/open-audiobook.ts";
import type { PlayerSession } from "../player/player-session.ts";
import { useAnnounce } from "../shell/announce.tsx";
import { TextButton } from "../shell/form-controls.tsx";
import { SearchField } from "../shell/search-field.tsx";
import { foundLines, passageOf } from "./found-lines.ts";
import { ReadAlong } from "./read-along.tsx";

/** What the field and the room below it take from the height of the text. */
const fieldRoom = 52;

/**
 * The transcript of the audiobook in the player, with a field on top that
 * searches the lines on the phone. While something is looked for, the lines
 * found are in the transcript's place.
 */
export function TranscriptView({
  session,
  transcript,
  height,
  search = false,
}: {
  session: PlayerSession;
  transcript: TranscriptLines;
  height: number;
  /** Opened to search: the field takes the keyboard. */
  search?: boolean;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation([
    "transcripts",
    "audiobooks",
    "common",
    "reader",
  ]);
  const format = useFormat();
  const { fileId, bookId } = session;
  const { lines, until, sha256 } = transcript;
  const [typed, setTyped] = useState("");
  // The field keeps its own text, so emptying it takes a new one.
  const [fields, setFields] = useState(0);
  const found = useMemo(() => foundLines(lines, typed), [lines, typed]);
  useAnnounce(
    found &&
      (found.length === 0
        ? t("nothing")
        : t("reader:results", {
            count: found.length,
            formatted: format.number(found.length),
          })),
  );

  const empty = useCallback(() => {
    setTyped("");
    setFields((before) => before + 1);
    Keyboard.dismiss();
  }, []);
  const play = useCallback(
    (start: number) => {
      empty();
      void playFrom({ fileId, bookId, sha256 }, start, hitLeadMs);
    },
    [empty, fileId, bookId, sha256],
  );

  const area = useRef<HostInstance>(null);
  const covered = useKeyboardOver(area);

  return (
    <View style={styles.view}>
      <View style={styles.search}>
        <View style={styles.field}>
          <SearchField
            key={fields}
            label={t("searchLine")}
            autoFocus={search && fields === 0}
            onChangeText={setTyped}
            onSubmitEditing={() => {
              const first = found?.[0];
              const line = first === undefined ? undefined : lines[first];
              if (line) play(line.start);
            }}
          />
        </View>
        {typed !== "" && (
          <TextButton label={t("common:form.cancel")} onPress={empty} />
        )}
      </View>
      {found === null ? (
        <ReadAlong
          session={session}
          transcript={transcript}
          height={height - fieldRoom}
        />
      ) : (
        <View
          ref={area}
          style={[styles.card, { height: height - fieldRoom }]}
          collapsable={false}
        >
          <FlashList
            data={found}
            extraData={typed}
            keyExtractor={String}
            renderItem={({ item }) => {
              const start = lines[item]?.start ?? 0;
              const chapter = chapterAt(session.line, start);
              const name =
                session.line.chapters.length > 0
                  ? chapter.title ||
                    t("audiobooks:player.chapter", {
                      number: chapter.index + 1,
                    })
                  : null;
              return (
                <FoundRow
                  lines={lines}
                  index={item}
                  typed={typed}
                  place={[name, clock(start)].filter(Boolean).join(" · ")}
                  onPlay={play}
                />
              );
            }}
            ListHeaderComponent={
              until === null ? undefined : (
                <Text style={styles.note}>
                  {t("transcribe.upTo", { time: clock(until) })}
                </Text>
              )
            }
            ListEmptyComponent={<Text style={styles.note}>{t("nothing")}</Text>}
            contentContainerStyle={[
              styles.hits,
              { paddingBottom: 6 + covered },
            ]}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            nestedScrollEnabled
            scrollsToTop={false}
          />
        </View>
      )}
    </View>
  );
}

/** How much of the view lies under the keyboard, so that its last line can be scrolled above it. */
function useKeyboardOver(ref: { current: HostInstance | null }) {
  const [covered, setCovered] = useState(0);
  useEffect(() => {
    const shown = Keyboard.addListener(
      "keyboardDidShow",
      ({ endCoordinates }) =>
        ref.current?.measureInWindow((_x, y, _width, height) =>
          setCovered(Math.max(0, y + height - endCoordinates.screenY)),
        ),
    );
    const hidden = Keyboard.addListener("keyboardDidHide", () => setCovered(0));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [ref]);
  return covered;
}

const FoundRow = memo(function FoundRow({
  lines,
  index,
  typed,
  place,
  onPlay,
}: {
  lines: TranscriptLines["lines"];
  index: number;
  typed: string;
  place: string;
  onPlay: (start: number) => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("transcripts");
  const start = lines[index]?.start ?? 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={t("playFrom", { time: clock(start) })}
      onPress={() => onPlay(start)}
      style={({ pressed }) => [styles.hit, pressed && styles.pressed]}
    >
      <Text style={styles.passage}>
        {passageOf(lines, index, typed).map((part, i) => (
          <Text
            // biome-ignore lint/suspicious/noArrayIndexKey: the pieces of one text
            key={i}
            style={part.marked && styles.marked}
          >
            {part.text}
          </Text>
        ))}
      </Text>
      <Text style={styles.place}>{place}</Text>
    </Pressable>
  );
});

const themedStyles = themed((colors) =>
  StyleSheet.create({
    view: { alignSelf: "stretch", gap: 8 },
    search: { flexDirection: "row", alignItems: "center", gap: 8 },
    field: { flex: 1 },
    card: {
      overflow: "hidden",
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.surface,
    },
    hits: { paddingHorizontal: 21, paddingTop: 6 },
    note: {
      paddingVertical: 8,
      fontSize: 14,
      lineHeight: 20,
      color: colors.inkMuted,
    },
    hit: { minHeight: 44, paddingVertical: 8, gap: 2 },
    pressed: { opacity: 0.6 },
    passage: {
      fontFamily: fonts.passage,
      fontSize: 22,
      lineHeight: 30,
      color: colors.inkNav,
    },
    marked: { color: colors.ink, backgroundColor: colors.accentTint },
    place: {
      fontSize: 13,
      lineHeight: 18,
      color: colors.inkMuted,
      fontVariant: ["tabular-nums"],
    },
  }),
);
