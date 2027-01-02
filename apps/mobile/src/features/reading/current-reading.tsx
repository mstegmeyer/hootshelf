import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { fileToOpen, isDownloaded } from "../../data/downloads.ts";
import { listCurrent, type ReadingItem } from "../../data/reading.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { BookCover } from "../books/book-cover.tsx";
import { Section } from "../books/section.tsx";
import { cancelDownload, useDownloadProgress } from "../downloads/files.ts";
import { useIsListening, useOpenAudiobook } from "../player/open-audiobook.ts";
import { useOpenFile } from "../reader/open-file.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { useSession } from "../session/session.ts";
import { RowButton } from "../shell/form-controls.tsx";
import { titleFont } from "../shell/title-font.ts";
import { useServerReachable } from "../sync/refresh.ts";
import { useWaitingIds, WaitingMark } from "../sync/waiting-mark.tsx";
import { useIsCleared } from "./clear-status.ts";
import { openBook } from "./open-book.ts";
import { PageEdge } from "./page-edge.tsx";

const coverWidth = 64;
const cardGap = 14;

/** Touches go to the button behind it, whose label a screen reader reads. */
const onlyDrawn = {
  pointerEvents: "none",
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
} as const;

/** What the book is when it is not on a shelf of the household. */
function OutsideBadge({ item }: { item: ReadingItem }) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("reading");
  return (
    <View style={styles.badge}>
      <Text style={styles.badgeText}>
        {item.borrowedFrom
          ? t("borrowedFrom", { name: item.borrowedFrom })
          : t("notInLibrary")}
      </Text>
    </View>
  );
}

export function CurrentReading() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("reading");
  const userId = useSession().user?.id ?? "";
  const isCleared = useIsCleared();
  const items = useLocalData((db) => listCurrent(db, userId)).items.filter(
    ({ id }) => !isCleared({ id, status: "reading" }),
  );
  const waiting = useWaitingIds().readings;

  return (
    <Section title={t("current.title")}>
      {items.length === 0 ? (
        <Text style={styles.empty}>{t("current.empty")}</Text>
      ) : (
        <View style={styles.list}>
          {items.map((item) => (
            <CurrentCard
              key={item.id}
              item={item}
              waiting={waiting.has(item.id)}
            />
          ))}
        </View>
      )}
    </Section>
  );
}

function CurrentCard({
  item,
  waiting,
}: {
  item: ReadingItem;
  /** Whether it has changes that wait to be sent. */
  waiting: boolean;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation([
    "reading",
    "common",
    "downloads",
    "reader",
    "audiobooks",
  ]);
  const format = useFormat();
  const reachable = useServerReachable();
  const openFile = useOpenFile();
  const openAudiobook = useOpenAudiobook();
  const file = useLocalData((db) => fileToOpen(db, item.book.id));
  const listening = useIsListening(file?.fileId ?? "");
  const downloaded = useLocalData((db) =>
    file ? isDownloaded(db, file.fileId) : false,
  );
  const transfer = useDownloadProgress(file?.fileId ?? "");
  // A transfer of a file already on the device (a re-fetch) is not shown.
  const progress = downloaded ? null : transfer;
  const cannotStart = !downloaded && !reachable && !listening;
  const comesFirst = progress !== null && file?.format !== "audio";
  const [pressed, setPressed] = useState(false);

  return (
    <View style={styles.card}>
      <View style={[styles.book, pressed && styles.pressed]}>
        {/* Behind the book, not around it: within a button, neither a finger
            nor a screen reader could move the page. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${item.book.title}, ${item.book.authors.join(", ")}`}
          onPress={() => openBook(item.book.id)}
          onPressIn={() => setPressed(true)}
          onPressOut={() => setPressed(false)}
          style={StyleSheet.absoluteFill}
        />
        <View {...onlyDrawn}>
          <BookCover
            id={item.book.id}
            title={item.book.title}
            authors={item.book.authors}
            thumbnailUrl={item.book.thumbnailUrl}
            size="small"
            width={coverWidth}
          />
        </View>
        <View pointerEvents="box-none" style={styles.text}>
          <View {...onlyDrawn} style={styles.words}>
            <Text style={styles.title}>{item.book.title}</Text>
            <Text style={styles.author}>
              {[
                item.book.authors.join(", "),
                item.startedOn &&
                  t("current.started", { date: format.day(item.startedOn) }),
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            {!item.inLibrary && <OutsideBadge item={item} />}
          </View>
          <View style={styles.progress}>
            <PageEdge
              book={item.book}
              page={item.page}
              time={item.time}
              timeOnly={item.book.audiobookOnly}
            />
          </View>
          {waiting && (
            <View {...onlyDrawn}>
              <WaitingMark />
            </View>
          )}
        </View>
      </View>
      {file && (
        <View style={styles.actions}>
          <RowButton
            primary
            label={
              file.format !== "audio"
                ? t("reader:continue")
                : listening
                  ? t("audiobooks:player.pause")
                  : t("audiobooks:continue")
            }
            disabled={comesFirst || cannotStart}
            onPress={() =>
              file.format === "audio" ? openAudiobook(file) : openFile(file)
            }
          />
          {progress !== null && (
            <RowButton
              label={t("common:form.cancel")}
              onPress={() => cancelDownload(file.fileId)}
            />
          )}
        </View>
      )}
      {progress !== null && (
        <Text style={styles.hint}>
          {t("downloads:progress", { percent: Math.round(progress * 100) })}
        </Text>
      )}
      {file && progress === null && cannotStart && <NeedsServerHint />}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    list: { gap: 12 },
    card: {
      gap: 12,
      padding: 14,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.surface,
    },
    book: { flexDirection: "row", gap: cardGap },
    pressed: { opacity: 0.7 },
    text: { flex: 1, gap: 2 },
    words: { gap: 2 },
    title: {
      ...titleFont,
      fontSize: 17,
      lineHeight: 22,
      color: colors.ink,
    },
    author: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    badge: {
      alignSelf: "flex-start",
      marginTop: 2,
      paddingHorizontal: 8,
      borderRadius: 10,
      backgroundColor: colors.chip,
    },
    badgeText: {
      fontSize: 12,
      lineHeight: 18,
      fontWeight: "500",
      color: colors.inkNav,
    },
    progress: { marginTop: "auto", paddingTop: 10, paddingBottom: 2 },
    // Lined up with the text, as on the web.
    actions: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
      marginLeft: coverWidth + cardGap,
    },
    hint: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
    empty: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
  }),
);
