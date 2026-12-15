import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { fileToOpen, isDownloaded } from "../../data/downloads.ts";
import { listCurrent, type ReadingItem } from "../../data/reading.ts";
import { useFormat } from "../../format.ts";
import { colors, fonts } from "../../theme.ts";
import { useLocalData } from "../../use-local-data.ts";
import { BookCover } from "../books/book-cover.tsx";
import { Section } from "../books/section.tsx";
import { RowButton } from "../connect/form-controls.tsx";
import { cancelDownload, useDownloadProgress } from "../downloads/files.ts";
import { useIsListening, useOpenAudiobook } from "../player/open-audiobook.ts";
import { readerDevice, useOpenFile } from "../reader/open-file.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { useSession } from "../session/session.ts";
import { useServerReachable } from "../sync/refresh.ts";
import { useWaitingIds, WaitingMark } from "../sync/waiting-mark.tsx";
import { PageReached } from "./book-reading.tsx";
import { openBook } from "./open-book.ts";
import { useReadingRefusal } from "./refusal.ts";
import { useFinish } from "./use-finish.ts";

const coverWidth = 64;
const cardGap = 14;

/** What the book is when it is not on a shelf of the household. */
function OutsideBadge({ item }: { item: ReadingItem }) {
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
  const { t } = useTranslation("reading");
  const userId = useSession().user?.id ?? "";
  const { items } = useLocalData((db) => listCurrent(db, userId));

  return (
    <Section title={t("current.title")}>
      {items.length === 0 ? (
        <Text style={styles.empty}>{t("current.empty")}</Text>
      ) : (
        <View style={styles.list}>
          {items.map((item) => (
            <CurrentCard key={item.id} item={item} />
          ))}
        </View>
      )}
    </Section>
  );
}

function CurrentCard({ item }: { item: ReadingItem }) {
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
  const file = useLocalData((db) => fileToOpen(db, item.book.id, readerDevice));
  const listening = useIsListening(file?.fileId ?? "");
  const downloaded = useLocalData((db) =>
    file ? isDownloaded(db, file.fileId) : false,
  );
  const transfer = useDownloadProgress(file?.fileId ?? "");
  // A transfer of a file already on the device (a re-fetch) is not shown.
  const progress = downloaded ? null : transfer;
  const cannotStart = !downloaded && !reachable;
  const waiting = useWaitingIds();
  const markFinished = useFinish();
  const refusalMessage = useReadingRefusal();
  // A list's button has no room to say why the phone refused it.
  const finish = () => {
    const refused = markFinished(item.book, { status: item.status });
    if (refused) Alert.alert(refusalMessage(refused));
  };

  return (
    <View style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${item.book.title}, ${item.book.authors.join(", ")}`}
        onPress={() => openBook(item.book.id)}
        style={({ pressed }) => [styles.book, pressed && styles.pressed]}
      >
        <BookCover
          id={item.book.id}
          title={item.book.title}
          authors={item.book.authors}
          thumbnailUrl={item.book.thumbnailUrl}
          size="small"
          width={coverWidth}
        />
        <View style={styles.text}>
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
          <View style={styles.progress}>
            <PageReached page={item.page} time={item.time} book={item.book} />
          </View>
          {waiting.readings.has(item.id) && <WaitingMark />}
        </View>
      </Pressable>
      <View style={styles.actions}>
        {file && (
          <RowButton
            primary
            label={
              file.format !== "audio"
                ? t("reader:continue")
                : listening
                  ? t("audiobooks:player.pause")
                  : t("audiobooks:continue")
            }
            disabled={progress !== null || cannotStart}
            onPress={() =>
              file.format === "audio" ? openAudiobook(file) : openFile(file)
            }
          />
        )}
        {file && progress !== null && (
          <RowButton
            label={t("common:form.cancel")}
            onPress={() => cancelDownload(file.fileId)}
          />
        )}
        <RowButton
          primary={!file}
          label={t("book.updateProgress")}
          onPress={() =>
            router.push({
              pathname: "/progress",
              params: { bookId: item.book.id },
            })
          }
        />
        <RowButton label={t("book.finished")} onPress={finish} />
      </View>
      {progress !== null && (
        <Text style={styles.hint}>
          {t("downloads:progress", { percent: Math.round(progress * 100) })}
        </Text>
      )}
      {file && progress === null && cannotStart && <NeedsServerHint />}
    </View>
  );
}

const styles = StyleSheet.create({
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
  title: {
    fontFamily: fonts.title,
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
});
