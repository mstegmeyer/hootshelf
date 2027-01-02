import {
  type MarkEntry,
  type MarkFilter,
  markList,
  marksMarkdown,
} from "@hootshelf/core";
import { FlashList } from "@shopify/flash-list";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type HostInstance,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { getBook } from "../../data/library.ts";
import type { Mark, SharedHighlight } from "../../data/marks.ts";
import { useFormat } from "../../format.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { coverColor } from "../books/cover-place.ts";
import { useSession } from "../session/session.ts";
import { useCoveredHeight } from "../shell/above-keyboard.ts";
import { readableColumn } from "../shell/layout.ts";
import { SegmentedControl } from "../shell/segmented-control.tsx";
import { useSheetBottom } from "../shell/sheet.tsx";
import { Toolbar } from "../shell/toolbar";
import { useServerReachable, useSyncState } from "../sync/refresh.ts";
import { exportMarks } from "./export-marks.ts";
import { OwnMarkCard, SharedMarkCard } from "./mark-card.tsx";
import { NoMarks } from "./mark-list.tsx";
import { useNotice } from "./notice.ts";
import { useHighlightRemoved } from "./removed.ts";
import { RemovedLine } from "./removed-line.tsx";
import { type Sharer, useShared } from "./shared-people.ts";
import { useMarkJump } from "./use-mark-jump.ts";
import { draftOf, saveMark, useMarks } from "./use-marks.ts";

type Entry = MarkEntry<Mark, SharedHighlight>;
const me = "me";

export function BookMarksSheet() {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const { t } = useTranslation("marks");
  const { number } = useFormat();
  const { bookId } = useLocalSearchParams<{ bookId: string }>();
  const userId = useSession().user?.id ?? "";
  const book = useLocalData((db) => getBook(db, bookId, userId));
  const stored = useMarks(bookId);
  const { shared, sharers } = useShared(bookId);
  const highlightsOffered = useSyncState().highlights;
  const reachable = useServerReachable();
  const jump = useMarkJump(bookId, book?.files ?? [], () => router.back());
  const { notice, show } = useNotice();
  const [removed, setRemoved] = useState("");
  // Not kept beyond the page: what others shared stays unread until asked for.
  const [who, setWho] = useState<readonly string[]>([me]);
  const [chosenKind, setKind] = useState<MarkFilter["kind"]>("all");
  // The card being written on stays, also when its mark is removed elsewhere.
  const [writing, setWriting] = useState<Mark | null>(null);
  const page = useRef<HostInstance>(null);
  const covered = useCoveredHeight(page);
  const bottom = useSheetBottom();

  const onRemoved = (mark: Mark) => {
    setWriting(null);
    const message =
      mark.kind !== "highlight"
        ? t("removed")
        : !reachable && mark.shared
          ? t("highlightRemovedOffline")
          : t("highlightRemoved");
    setRemoved(message);
    show(message, {
      label: t("undo"),
      onPress: () => saveMark(draftOf(mark)),
    });
  };
  useHighlightRemoved(onRemoved);

  const mine =
    writing && !stored.some(({ id }) => id === writing.id)
      ? [...stored, writing]
      : stored;
  const chosenShared = shared.filter(({ userId }) => who.includes(userId));
  const highlighted =
    (who.includes(me) && mine.some(({ kind }) => kind === "highlight")) ||
    chosenShared.length > 0;
  const bookmarked =
    who.includes(me) && mine.some(({ kind }) => kind !== "highlight");
  const both = highlighted && bookmarked;
  const list = markList(mine, shared, {
    who,
    kind: both ? chosenKind : "all",
  });
  const firstEarlier = list.find(({ earlier }) => earlier)?.entry.id;
  const missing = (["epub", "audio"] as const).filter(
    (format) =>
      !book?.files.some((file) => file.format === format) &&
      mine.some((mark) => mark.format === format),
  );
  const markdown =
    highlightsOffered && book && stored.length > 0
      ? marksMarkdown({
          title: book.title,
          authors: book.authors,
          pageCount: book.pageCount,
          marks: stored,
          labels: {
            earlier: t("earlier"),
            page: (page) => t("page", { page }),
            colours: {
              yellow: t("yellow"),
              green: t("green"),
              blue: t("blue"),
              pink: t("pink"),
            },
          },
        })
      : null;

  const toggle = (id: string) =>
    setWho((chosen) =>
      chosen.includes(id)
        ? chosen.filter((other) => other !== id)
        : [...chosen, id],
    );
  const face = ({ id, name, count }: Sharer) => {
    const chosen = who.includes(id);
    const label =
      chosen || id === me
        ? name
        : t("sharedCount", { name, count, formatted: number(count) });
    return (
      <Pressable
        key={id}
        accessibilityRole="button"
        accessibilityState={{ selected: chosen }}
        onPress={() => toggle(id)}
        style={[styles.face, chosen && styles.chosenFace]}
      >
        <View
          style={[
            styles.avatar,
            { backgroundColor: coverColor(id === me ? userId : id) },
          ]}
        >
          <Text style={styles.initial} allowFontScaling={false}>
            {name.charAt(0).toUpperCase()}
          </Text>
        </View>
        <Text style={styles.faceName}>{label}</Text>
      </Pressable>
    );
  };

  const header = (
    <View style={styles.header}>
      {sharers.length > 0 && (
        <View style={styles.faces}>
          {face({ id: me, name: t("you"), count: mine.length })}
          {sharers.map(face)}
        </View>
      )}
      {both && (
        <SegmentedControl
          label={t("listTitle")}
          value={chosenKind}
          options={[
            { value: "all", label: t("all") },
            { value: "highlights", label: t("highlights") },
            { value: "bookmarks", label: t("bookmarks") },
          ]}
          onChange={setKind}
        />
      )}
      {missing.map((format) => (
        <Text key={format} style={styles.muted}>
          {t(format === "epub" ? "noEbook" : "noAudiobook")}
        </Text>
      ))}
    </View>
  );

  const renderItem = ({ item }: { item: Entry }) => (
    <View style={styles.entry}>
      {item.entry.id === firstEarlier && (
        <View style={styles.earlier}>
          <Text accessibilityRole="header" style={styles.heading}>
            {t("earlier")}
          </Text>
          <Text style={styles.muted}>{t("earlierText")}</Text>
        </View>
      )}
      {item.who === me ? (
        // Keyed, as the list gives a drawn row to another mark.
        <OwnMarkCard
          key={item.entry.id}
          mark={item.entry as Mark}
          pageCount={book?.pageCount ?? null}
          writing={writing?.id === item.entry.id}
          onWrite={setWriting}
          // A field left for another card's must not close that one.
          onWritten={() =>
            setWriting((now) => (now?.id === item.entry.id ? null : now))
          }
          onRemoved={onRemoved}
          onJump={jump(item.entry as Mark)}
        />
      ) : (
        <SharedMarkCard entry={item.entry as SharedHighlight} />
      )}
    </View>
  );

  return (
    <View ref={page} style={[styles.sheet, { marginBottom: covered }]}>
      <Stack.Screen
        options={{ title: highlightsOffered ? t("listTitle") : t("yours") }}
      />
      <Toolbar placement="left">
        <Toolbar.Button onPress={() => router.back()}>
          {t("done")}
        </Toolbar.Button>
      </Toolbar>
      {book && markdown && (
        <Toolbar placement="right">
          <Toolbar.Button
            icon="square.and.arrow.up"
            accessibilityLabel={t("exportMarkdown")}
            onPress={() =>
              void exportMarks(
                t("exportName", { title: book.title }),
                markdown,
              ).catch(() => {})
            }
          />
        </Toolbar>
      )}
      <FlashList
        data={list}
        keyExtractor={({ entry }) => entry.id}
        renderItem={renderItem}
        extraData={[writing?.id, book]}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <NoMarks
            text={t("emptyReading")}
            colors={{
              ink: colors.ink,
              muted: colors.inkMuted,
              line: colors.border,
            }}
          />
        }
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        contentContainerStyle={{ paddingBottom: 24 + bottom }}
      />
      {notice && (
        <View style={{ paddingBottom: bottom }}>
          <RemovedLine
            notice={notice}
            message={removed}
            ink={colors.ink}
            accent={colors.accent}
          />
        </View>
      )}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    sheet: { flex: 1 },
    header: { ...readableColumn, paddingHorizontal: 16, gap: 10 },
    faces: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingTop: 8 },
    face: {
      minHeight: 44,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingLeft: 6,
      paddingRight: 14,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.control,
    },
    chosenFace: {
      borderWidth: 2,
      borderColor: colors.accent,
      backgroundColor: colors.raised,
    },
    avatar: {
      width: 30,
      height: 30,
      borderRadius: 15,
      alignItems: "center",
      justifyContent: "center",
    },
    initial: { fontSize: 14, fontWeight: "600", color: colors.white },
    faceName: {
      flexShrink: 1,
      fontSize: 15,
      lineHeight: 20,
      color: colors.ink,
    },
    entry: { ...readableColumn, paddingHorizontal: 16, paddingTop: 10 },
    earlier: { paddingVertical: 10, gap: 2 },
    heading: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
    muted: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
  }),
);
