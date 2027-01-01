import { chapterAt, clock, sleepMinutesLeft } from "@hootshelf/core";
import { router, useIsFocused, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { stillPlayable } from "../../data/open-player.ts";
import { playerSettings } from "../../data/player-settings.ts";
import { getMyReading } from "../../data/reading.ts";
import { useFormat } from "../../format.ts";
import { localDb } from "../../local-db.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { BookCover } from "../books/book-cover.tsx";
import { usePlayerMarks } from "../marks/player-marks.ts";
import {
  StartBar,
  useStartOffer,
  useStartReadThrough,
} from "../reading/start-bar.tsx";
import { useSession } from "../session/session.ts";
import { AlertText } from "../shell/announce.tsx";
import { RowButton } from "../shell/form-controls.tsx";
import {
  readableColumn,
  sheetMargin,
  twoPaneMinWidth,
} from "../shell/layout.ts";
import { appPalettes } from "../shell/palette.ts";
import { usePaneWidth } from "../shell/pane-width.tsx";
import { useScreenReader } from "../shell/screen-reader.ts";
import { useSheetSides } from "../shell/side-space.tsx";
import { ReaderSlider } from "../shell/slider.tsx";
import { titleFont } from "../shell/title-font.ts";
import { useServerReachable } from "../sync/refresh.ts";
import { ReadAlong } from "../transcripts/read-along.tsx";
import { useTranscriptLines } from "../transcripts/use-transcript-lines.ts";
import { IconButton, PillButton, SkipButton } from "./controls.tsx";
import {
  openPlayer,
  type PlayerSession,
  seekTo,
  skipBack,
  skipForward,
  togglePlay,
  usePlayerSession,
} from "./player-session.ts";
import { useSmoothTime } from "./smooth-time.ts";

/** The audiobook whose text is open, also when the player is shown again. */
let readFileId: string | null = null;

export function PlayerScreen() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["audiobooks", "marks", "transcripts"]);
  const format = useFormat();
  const { bookId, fileId } = useLocalSearchParams<{
    bookId?: string;
    fileId?: string;
  }>();
  const session = usePlayerSession();
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const sides = useSheetSides(sheetMargin);
  const userId = useSession().user?.id ?? "";
  const status = useLocalData(
    (db) => getMyReading(db, userId, session?.bookId ?? "")?.current?.status,
  );
  const settings = useLocalData(playerSettings);
  const [scrub, setScrub] = useState<number | null>(null);
  const [launching, setLaunching] = useState(() =>
    Boolean(bookId && fileId && session?.fileId !== fileId),
  );

  // Opening `/player?bookId=...&fileId=...` (e.g. from a quick action) starts
  // the player for that audiobook if it is still in the library.
  useEffect(() => {
    if (!bookId || !fileId) {
      setLaunching(false);
      return;
    }
    if (!stillPlayable(localDb, { bookId, fileId })) {
      setLaunching(false);
      return;
    }
    let active = true;
    setLaunching(true);
    void openPlayer({ bookId, fileId, autoplay: true })
      .catch(() => {})
      .finally(() => {
        if (active) setLaunching(false);
      });
    return () => {
      active = false;
    };
  }, [bookId, fileId]);

  const transcript = useTranscriptLines(session?.fileId, session?.time ?? 0);
  const [readId, setReadId] = useState(readFileId);
  const reads = transcript !== null && readId === session?.fileId;
  const reachable = useServerReachable();
  const width = usePaneWidth();
  const { height } = useWindowDimensions();
  // From this width, iOS shows the sheet as a card that is lower than the window.
  const isCard = process.env.EXPO_OS === "ios" && width >= twoPaneMinWidth;
  const textHeight = isCard
    ? textInCard
    : Math.min(Math.max(height - besideText, leastText), mostText);

  const bookmarks = usePlayerMarks(session);
  const screenReader = useScreenReader();

  useEffect(() => {
    if (!session && !launching && focused) router.back();
  }, [session, launching, focused]);
  if (!session) return null;

  const chapter = chapterAt(session.line, session.time);
  const length = Math.max(1, chapter.end - chapter.start);
  const chapterTitle =
    chapter.title ||
    (session.line.chapters.length > 0
      ? t("player.chapter", { number: chapter.index + 1 })
      : "");

  const timeLeft = (until: number) =>
    format.length(sleepMinutesLeft(until, Date.now()) * 60_000);
  const sleepStatus = () => {
    const { sleep } = session;
    if (!sleep) return null;
    return sleep.kind === "chapter"
      ? t("player.sleepOnChapter")
      : t("player.sleepOn", { time: timeLeft(sleep.until) });
  };

  // The row keeps one line on a phone only with a short text, so the pill
  // shows just the time left; its accessibility label is the whole sentence.
  const sleepPill = () => {
    const { sleep } = session;
    if (!sleep) return t("player.sleepPill");
    return sleep.kind === "chapter"
      ? t("player.sleepChapter")
      : timeLeft(sleep.until);
  };
  const chaptersLabel =
    session.line.chapters.length > 0
      ? t("player.chapters")
      : t("marks:bookmarks");
  const toggleText = () => {
    readFileId = reads ? null : session.fileId;
    setReadId(readFileId);
  };
  const finish = () =>
    router.push({
      pathname: "/finish-date",
      params: { bookId: session.bookId },
    });

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[
        styles.content,
        sides,
        { paddingBottom: insets.bottom + 16 },
      ]}
      // While the text still glides on iOS, this one would take every tap on the controls.
      disableScrollViewPanResponder={reads}
    >
      {/* iOS draws the sheet's grabber itself; Android's bottom sheet has none. */}
      {process.env.EXPO_OS === "android" && <View style={styles.handle} />}
      <View
        accessibilityLabel={t("player.region")}
        style={[styles.column, readableColumn]}
      >
        {/* On top: the sheet hangs from the bottom, so the controls stay put when it goes. */}
        <ListeningStartBar bookId={session.bookId} />
        <View style={styles.heading}>
          {!reads && (
            <BookCover
              id={session.bookId}
              title={session.title}
              authors={session.authors}
              thumbnailUrl={session.thumbnailUrl}
              size="small"
              width={coverWidth}
            />
          )}
          <View style={styles.titles}>
            <Text style={styles.title} numberOfLines={reads ? 1 : 3}>
              {session.title}
            </Text>
            {!reads && session.authors.length > 0 && (
              <Text style={styles.author} numberOfLines={2}>
                {session.authors.join(", ")}
              </Text>
            )}
            {/* In the chapter's place, so that the controls stay where they are. */}
            {session.waiting ? (
              <AlertText style={styles.chapter}>
                {t("player.waiting")}
              </AlertText>
            ) : (
              chapterTitle !== "" && (
                <Text style={styles.chapter} numberOfLines={reads ? 1 : 2}>
                  {chapterTitle}
                </Text>
              )
            )}
          </View>
          {bookmarks.offered && (
            <IconButton
              symbol={bookmarks.justSet ? "bookmark.fill" : "bookmark"}
              label={
                bookmarks.justSet
                  ? t("marks:removeBookmark")
                  : t("marks:bookmarkMoment")
              }
              size={24}
              onPress={bookmarks.toggle}
            />
          )}
        </View>

        {reads && (
          <ReadAlong
            session={session}
            transcript={transcript}
            height={textHeight}
          />
        )}

        {session.failed && (
          <AlertText style={styles.message}>{t("player.failed")}</AlertText>
        )}
        {session.atEnd && (
          <View style={styles.end}>
            <AlertText style={styles.message}>{t("player.ended")}</AlertText>
            {status === "reading" && (
              <RowButton primary label={t("player.finish")} onPress={finish} />
            )}
          </View>
        )}

        <Scrubber
          session={session}
          chapter={chapter}
          length={length}
          scrub={scrub}
          setScrub={setScrub}
          ticks={bookmarks.marks
            .filter((mark) => mark.found)
            .map((mark) => (mark.time ?? 0) - chapter.start)
            .filter((tick) => tick >= 0 && tick <= length)}
        />
        {/* Room for one is kept free: the sheet is as high as its content, so a
          line that came would move the bookmark button under the finger. With
          a screen reader the notice stays, so both are there. */}
        {bookmarks.offered && (
          <View style={styles.offers}>
            {session.backTo !== null && (!bookmarks.notice || screenReader) && (
              <RowButton
                label={t("marks:backToPlace")}
                onPress={() => seekTo(session.backTo ?? 0)}
              />
            )}
            {bookmarks.notice && <RowButton {...bookmarks.notice} />}
          </View>
        )}

        <View style={styles.transport}>
          <SkipButton
            direction="back"
            seconds={settings.skipBack}
            onPress={skipBack}
          />
          <IconButton
            symbol={session.playing ? "pause.fill" : "play.fill"}
            label={session.playing ? t("player.pause") : t("player.play")}
            size={52}
            onPress={togglePlay}
          />
          <SkipButton
            direction="forward"
            seconds={settings.skipForward}
            onPress={skipForward}
          />
        </View>

        <View style={styles.pills}>
          <PillButton
            symbol="speedometer"
            label={`${format.number(session.rate)}×`}
            accessibilityLabel={t("player.speed")}
            onPress={() => router.push("/player-speed")}
          />
          <PillButton
            symbol="moon.zzz"
            label={sleepPill()}
            accessibilityLabel={sleepStatus() ?? t("player.sleep")}
            onPress={() => router.push("/player-sleep")}
          />
          {(session.line.chapters.length > 0 || bookmarks.offered) && (
            <PillButton
              symbol="list.bullet"
              label={chaptersLabel}
              accessibilityLabel={chaptersLabel}
              onPress={() => router.push("/player-chapters")}
            />
          )}
          {transcript && (
            <>
              <PillButton
                symbol="text.alignleft"
                label={t("transcripts:readAlong.action")}
                selected={reads}
                onPress={toggleText}
              />
              <PillButton
                symbol="magnifyingglass"
                label={t("transcripts:search")}
                disabled={!reachable}
                onPress={() =>
                  router.push({
                    pathname: "/search-lines",
                    params: { fileId: session.fileId, overPlayer: "1" },
                  })
                }
              />
            </>
          )}
        </View>
      </View>
    </ScrollView>
  );
}

function ListeningStartBar({ bookId }: { bookId: string }) {
  const { t } = useTranslation("audiobooks");
  const palette = useThemed(appPalettes);
  const offer = useStartOffer(bookId);
  const start = useStartReadThrough();
  if (!offer.shown) return null;
  return (
    <StartBar
      question={t("player.askListening")}
      confirmLabel={t("player.yesTrack")}
      dismissLabel={t("player.justLooking")}
      palette={palette}
      onStart={() => start(bookId)}
      onDismiss={offer.dismiss}
    />
  );
}

const coverWidth = 88;

/** The height of the text: what the window has left beside the controls, within limits. */
const besideText = 520;
const leastText = 200;
const mostText = 480;
/** What the controls leave of a card's 660 points. */
const textInCard = 205;

const themedStyles = themed((colors) =>
  StyleSheet.create({
    // The sheet is as high as its content (`fitToContents`) and keeps clear of
    // the home indicator itself, as the other sheets do (`SheetContent`).
    scroll: { flexGrow: 0 },
    content: { paddingTop: 36, paddingHorizontal: 20, paddingBottom: 16 },
    handle: {
      position: "absolute",
      top: 10,
      alignSelf: "center",
      width: 32,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.control,
      opacity: 0.4,
    },
    column: { alignItems: "center", gap: 16 },
    heading: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "stretch",
      gap: 14,
    },
    titles: { flex: 1, gap: 2 },
    title: {
      ...titleFont,
      fontSize: 20,
      lineHeight: 25,
      color: colors.ink,
    },
    author: { fontSize: 15, lineHeight: 20, color: colors.inkMuted },
    chapter: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.accent,
    },
    scrubber: { width: "100%", gap: 2 },
    times: { flexDirection: "row", justifyContent: "space-between" },
    time: {
      fontSize: 13,
      lineHeight: 18,
      color: colors.inkMuted,
      fontVariant: ["tabular-nums"],
    },
    offers: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "center",
      gap: 8,
      minHeight: 44,
      // The room stands in for part of the gap on both sides.
      marginVertical: -8,
    },
    transport: { flexDirection: "row", alignItems: "center", gap: 28 },
    pills: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "center",
      gap: 10,
    },
    end: { alignItems: "center", gap: 10 },
    message: { fontSize: 15, lineHeight: 20, color: colors.inkMuted },
  }),
);

function Scrubber({
  session,
  chapter,
  length,
  scrub,
  setScrub,
  ticks,
}: {
  session: PlayerSession;
  chapter: ReturnType<typeof chapterAt>;
  length: number;
  scrub: number | null;
  setScrub(value: number | null): void;
  /** Bookmarks in the chapter. */
  ticks: number[];
}) {
  const palette = useThemed(appPalettes);
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("audiobooks");
  const time = useSmoothTime(
    session.time,
    session.playing,
    session.rate,
    chapter.end,
  );
  const elapsed = scrub ?? Math.min(length, Math.max(0, time - chapter.start));
  return (
    <View style={styles.scrubber}>
      <ReaderSlider
        value={elapsed}
        min={0}
        max={length}
        label={t("player.position")}
        valueText={clock(elapsed)}
        palette={palette}
        ticks={ticks}
        onChange={setScrub}
        onRelease={(value) => {
          setScrub(null);
          seekTo(chapter.start + value);
        }}
      />
      <View style={styles.times}>
        <Text style={styles.time}>{clock(elapsed)}</Text>
        <Text style={styles.time}>{`−${clock(length - elapsed)}`}</Text>
      </View>
    </View>
  );
}
