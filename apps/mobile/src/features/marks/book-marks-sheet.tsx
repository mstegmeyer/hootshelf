import { markPlace } from "@hootshelf/core";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, Text } from "react-native";
import { getBook } from "../../data/library.ts";
import type { Mark } from "../../data/marks.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { jumpToMark, openPlayer } from "../player/player-session.ts";
import { useOpenFile } from "../reader/open-file.ts";
import { useDownloadThenOpen } from "../reading/download-then-open.ts";
import { useSession } from "../session/session.ts";
import { readableColumn } from "../shell/layout.ts";
import { Toolbar } from "../shell/toolbar";
import { useServerReachable, useSyncState } from "../sync/refresh.ts";
import { MarkList, NoMarks } from "./mark-list.tsx";
import { useNotice } from "./notice.ts";
import { useHighlightRemoved } from "./removed.ts";
import { RemovedLine } from "./removed-line.tsx";
import { draftOf, saveMark, useMarks } from "./use-marks.ts";

export function BookMarksSheet() {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const { t } = useTranslation("marks");
  const { bookId } = useLocalSearchParams<{ bookId: string }>();
  const userId = useSession().user?.id ?? "";
  const book = useLocalData((db) => getBook(db, bookId, userId));
  const marks = useMarks(bookId);
  const highlightsOffered = useSyncState().highlights;
  const reachable = useServerReachable();
  const openFile = useOpenFile();
  const downloadThenOpen = useDownloadThenOpen();
  const { notice, show } = useNotice();
  const [removed, setRemoved] = useState("");
  const onRemoved = (mark: Mark) => {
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
  const listColors = {
    ink: colors.ink,
    muted: colors.inkMuted,
    line: colors.border,
  };

  const fileOf = (format: Mark["format"]) =>
    book?.files.find((file) => file.format === format);
  const jump = (mark: Mark) => {
    const file = fileOf(mark.format);
    const place = markPlace(mark);
    if (!file || !place) return undefined;
    const target = {
      bookId,
      fileId: file.id,
      format: file.format,
      size: file.size,
    };
    if (place.format !== "audio") {
      return () => void openFile(target, mark.id);
    }
    const at = mark.time ?? 0;
    return () =>
      void downloadThenOpen(target, async () => {
        await openPlayer(target);
        jumpToMark(at);
        router.back();
        router.push("/player");
      });
  };

  const missing = (["epub", "audio"] as const).filter(
    (format) => !fileOf(format) && marks.some((m) => m.format === format),
  );

  return (
    <ScrollView
      style={styles.sheet}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
    >
      <Stack.Screen
        options={{ title: highlightsOffered ? t("yoursAll") : t("yours") }}
      />
      <Toolbar placement="left">
        <Toolbar.Button onPress={() => router.back()}>
          {t("done")}
        </Toolbar.Button>
      </Toolbar>
      {missing.map((format) => (
        <Text key={format} style={styles.missing}>
          {t(format === "epub" ? "noEbook" : "noAudiobook")}
        </Text>
      ))}
      {notice && (
        <RemovedLine
          notice={notice}
          message={removed}
          ink={colors.ink}
          accent={colors.accent}
        />
      )}
      {marks.length === 0 ? (
        <NoMarks text={t("emptyReading")} colors={listColors} />
      ) : (
        <MarkList
          marks={marks}
          pageCount={book?.pageCount ?? null}
          colors={listColors}
          onJump={jump}
          onRemoved={onRemoved}
        />
      )}
    </ScrollView>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    sheet: { flex: 1 },
    content: { ...readableColumn, paddingBottom: 32 },
    missing: {
      fontSize: 14,
      lineHeight: 20,
      paddingHorizontal: 20,
      paddingBottom: 8,
      color: colors.inkMuted,
    },
  }),
);
