import { chapterAt } from "@hootshelf/core";
import {
  router,
  Stack,
  useIsFocused,
  useLocalSearchParams,
  usePathname,
} from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { stillPlayable } from "../../data/open-player.ts";
import { playerSettings } from "../../data/player-settings.ts";
import { getMyReading } from "../../data/reading.ts";
import { localDb } from "../../local-db.ts";
import type { Colors } from "../../theme.ts";
import { OwnColors, themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { usePlayerMarks } from "../marks/player-marks.ts";
import { useReadingRefusal } from "../reading/refusal.ts";
import {
  StartBar,
  useStartOffer,
  useStartReadThrough,
} from "../reading/start-bar.tsx";
import { useFinish } from "../reading/use-finish.ts";
import { useSession } from "../session/session.ts";
import { showActionMenu } from "../shell/action-menu";
import { AlertText } from "../shell/announce.tsx";
import { openBook } from "../shell/chosen-book.ts";
import { PrimaryButton, RowButton } from "../shell/form-controls.tsx";
import { useKeyboardTop } from "../shell/keyboard-top.ts";
import { readableColumn, sheetMargin } from "../shell/layout.ts";
import type { Palette } from "../shell/palette.ts";
import { usePaneWidth } from "../shell/pane-width.tsx";
import { playerColors, roomOf } from "../shell/room.ts";
import { useScreenReader } from "../shell/screen-reader.ts";
import { useSheetSides } from "../shell/side-space.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { PlatformSymbol } from "../shell/symbol.tsx";
import { titleFont } from "../shell/title-font.ts";
import { TranscriptView } from "../transcripts/transcript-view.tsx";
import { useTranscriptLines } from "../transcripts/use-transcript-lines.ts";
import { ChapterEdge } from "./chapter-edge.tsx";
import { IconButton, PillButton, PlayButton, SkipButton } from "./controls.tsx";
import { NoteField } from "./note-field.tsx";
import { PlayerCover } from "./player-cover.tsx";
import { playerLayout, toolsInTwoRows } from "./player-layout.ts";
import {
  closePlayer,
  openPlayer,
  type PlayerSession,
  pausePlayer,
  playPlayer,
  seekTo,
  skipBack,
  skipForward,
  togglePlay,
  usePlayerSession,
} from "./player-session.ts";
import { SleepTool, SpeedTool, Tool } from "./player-tools.tsx";

/** Whether the transcript was asked for, which is kept while the app runs. */
let readsTranscript = false;

export function PlayerScreen() {
  const { bookId, fileId, search } = useLocalSearchParams<{
    bookId?: string;
    fileId?: string;
    search?: string;
  }>();
  const session = usePlayerSession();
  const focused = useIsFocused();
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
    // Somebody who looks for a line chooses where it goes on.
    if (search) pausePlayer();
    void openPlayer({ bookId, fileId, autoplay: !search })
      .catch(() => {})
      .finally(() => {
        if (active) setLaunching(false);
      });
    return () => {
      active = false;
    };
  }, [bookId, fileId, search]);

  useEffect(() => {
    if (!session && !launching && focused) router.back();
  }, [session, launching, focused]);
  if (!session) return null;

  const room = roomOf(session.thumbnailUrl);
  return (
    <OwnColors.Provider value={playerColors(room)}>
      <Stack.Screen options={{ contentStyle: { backgroundColor: room } }} />
      <Player session={session} search={Boolean(search)} />
    </OwnColors.Provider>
  );
}

function Player({
  session,
  search,
}: {
  session: PlayerSession;
  /** Opened to look for a line. */
  search: boolean;
}) {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const { t } = useTranslation([
    "audiobooks",
    "marks",
    "transcripts",
    "common",
  ]);
  const insets = useSafeAreaInsets();
  const sides = useSheetSides(sheetMargin);
  const pathname = usePathname();
  const userId = useSession().user?.id ?? "";
  const markRead = useFinish();
  const refusalMessage = useReadingRefusal();
  const status = useLocalData(
    (db) => getMyReading(db, userId, session.bookId)?.current?.status,
  );
  const settings = useLocalData(playerSettings);
  const bookmarks = usePlayerMarks(session);
  const screenReader = useScreenReader();
  const keyboard = useKeyboardTop();
  const window = useWindowDimensions();
  // The sheet's own size: on an iPad it is a card much smaller than the window.
  const paneWidth = usePaneWidth();
  const [size, setSize] = useState({
    height: window.height,
    width: paneWidth,
  });
  const scroll = useRef<ScrollViewInstance>(null);
  // The cover grows while the sheet rises, not when it comes back later.
  const [rising, setRising] = useState(true);
  useEffect(() => setRising(false), []);
  const [textHeight, setTextHeight] = useState(leastText);

  const transcript = useTranscriptLines(session.fileId, session.time);
  const [chosen, setChosen] = useState(() => {
    if (search) readsTranscript = true;
    return readsTranscript;
  });
  const [toSearch, setToSearch] = useState(search);
  const note = bookmarks.writing !== null;
  const { cover, beside, inPlace } = playerLayout({
    ...size,
    fontScale: window.fontScale,
    transcript: transcript !== null && chosen,
    note,
  });
  const reads = transcript !== null && (chosen || beside);
  // A note is typed above the keyboard, for which the controls make way.
  const writing = note && keyboard > 0;
  // The field is the last thing on the page then: what is still too tall scrolls to it.
  const showField = () => {
    if (writing) scroll.current?.scrollToEnd({ animated: false });
  };

  const chapter = chapterAt(session.line, session.time);
  const chapterTitle =
    chapter.title ||
    (session.line.chapters.length > 0
      ? t("player.chapter", { number: chapter.index + 1 })
      : "");
  const trouble = session.waiting
    ? t("player.waiting")
    : session.failed
      ? t("player.failed")
      : session.atEnd
        ? t("player.ended")
        : null;
  const heading = trouble ?? (chapterTitle || session.title);
  const chaptersLabel =
    session.line.chapters.length > 0
      ? t("player.chapters")
      : t("marks:bookmarks");
  const finishing = session.atEnd && status === "reading";

  const toggleText = () => {
    readsTranscript = !reads;
    setChosen(readsTranscript);
    setToSearch(false);
  };
  const finish = () => {
    const { refused } = markRead({ id: session.bookId }, { status: "reading" });
    if (refused) {
      showSnackbar({ message: refusalMessage(refused), tone: "error" });
    }
  };
  const showMore = () =>
    showActionMenu({
      title: session.title,
      cancel: t("common:form.cancel"),
      actions: [
        ...(bookmarks.offered
          ? [
              {
                label: t("marks:bookmarks"),
                onPress: () =>
                  router.push({
                    pathname: "/player-chapters",
                    params: { tab: "bookmarks" },
                  }),
              },
            ]
          : []),
        {
          label: t("player.openBook"),
          onPress: () => {
            router.back();
            openBook(pathname, session.bookId);
          },
        },
        { label: t("player.stop"), onPress: closePlayer },
      ],
    });

  const text = reads && (
    <View
      style={[styles.text, writing && styles.textWhileWriting]}
      onLayout={({ nativeEvent }) => setTextHeight(nativeEvent.layout.height)}
    >
      <View style={StyleSheet.absoluteFill}>
        <TranscriptView
          key={session.fileId}
          session={session}
          transcript={transcript}
          height={textHeight}
          search={toSearch}
        />
      </View>
    </View>
  );

  return (
    <View
      // Flattened, it lies beside the page, and iOS takes it for a header that
      // leaves the page no height.
      collapsable={false}
      style={[styles.sheet, { paddingBottom: writing ? keyboard : 0 }]}
      onLayout={({ nativeEvent: { layout } }) =>
        setSize({ height: layout.height, width: layout.width })
      }
    >
      <ScrollView
        ref={scroll}
        onLayout={showField}
        onContentSizeChange={showField}
        style={styles.fill}
        contentContainerStyle={[
          styles.content,
          sides,
          { paddingBottom: writing ? 8 : insets.bottom + 12 },
        ]}
        // While the text still glides on iOS, this one would take every tap on the controls.
        disableScrollViewPanResponder={reads}
        // A found line plays with the first tap, also while something is typed.
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.top}>
          <IconButton
            symbol="chevron.down"
            label={t("player.close")}
            size={24}
            onPress={() => router.back()}
          />
          <View style={styles.topEnd}>
            {(session.line.chapters.length > 0 || bookmarks.offered) && (
              <PillButton
                symbol="list.bullet"
                label={chaptersLabel}
                onPress={() => router.push("/player-chapters")}
              />
            )}
            <IconButton
              symbol="ellipsis"
              label={t("player.more")}
              size={24}
              onPress={showMore}
            />
          </View>
        </View>

        <View
          accessibilityLabel={t("player.region")}
          style={[styles.fill, beside && reads && styles.beside]}
        >
          <View
            style={[
              styles.column,
              beside && reads
                ? styles.half
                : [styles.fillColumn, readableColumn],
            ]}
          >
            <ListeningStartBar bookId={session.bookId} />
            {!inPlace && (
              <View style={[styles.stage, { minHeight: cover * 1.5 + 8 }]}>
                <PlayerCover session={session} width={cover} grows={rising} />
              </View>
            )}
            <View style={styles.heading}>
              {inPlace && <PlayerCover session={session} width={cover} />}
              <View style={styles.titles}>
                {trouble ? (
                  <AlertText style={styles.trouble}>{trouble}</AlertText>
                ) : (
                  <Text style={styles.chapter} numberOfLines={inPlace ? 1 : 2}>
                    {heading}
                  </Text>
                )}
                {heading !== session.title && (
                  <Text style={styles.title} numberOfLines={inPlace ? 1 : 2}>
                    {session.title}
                  </Text>
                )}
              </View>
              {bookmarks.offered && (
                <IconButton
                  // While a note is typed, it only closes the field.
                  symbol={
                    note
                      ? "checkmark"
                      : bookmarks.justSet
                        ? "bookmark.fill"
                        : "bookmark"
                  }
                  label={
                    note
                      ? t("marks:done")
                      : bookmarks.justSet
                        ? t("marks:removeBookmark")
                        : t("marks:bookmarkMoment")
                  }
                  size={24}
                  onPress={bookmarks.toggle}
                />
              )}
            </View>

            {inPlace && text}

            {bookmarks.offered && (
              <View style={styles.offers}>
                {bookmarks.writing ? (
                  <NoteField
                    key={bookmarks.writing.id}
                    mark={bookmarks.writing}
                    onLeave={bookmarks.leaveNote}
                  />
                ) : (
                  <>
                    {session.backTo !== null &&
                      (!bookmarks.notice || screenReader) && (
                        <RowButton
                          label={t("marks:backToPlace")}
                          onPress={() => seekTo(session.backTo ?? 0)}
                        />
                      )}
                    {bookmarks.notice?.text && (
                      <Text style={styles.saved}>{bookmarks.notice.text}</Text>
                    )}
                    {bookmarks.notice && (
                      <RowButton
                        label={bookmarks.notice.label}
                        onPress={bookmarks.notice.onPress}
                      />
                    )}
                  </>
                )}
              </View>
            )}

            {!writing && (
              <>
                <ChapterEdge
                  session={session}
                  marks={bookmarks.marks
                    .filter((mark) => mark.found)
                    .map((mark) => mark.time ?? 0)}
                />
                {finishing ? (
                  <View style={styles.transport}>
                    <View style={styles.finish}>
                      <PrimaryButton
                        label={t("player.finishTitle", {
                          title: session.title,
                        })}
                        onPress={finish}
                      />
                    </View>
                    <RowButton
                      label={t("player.startAgain")}
                      onPress={() => {
                        seekTo(0);
                        playPlayer();
                      }}
                    />
                  </View>
                ) : (
                  <View style={styles.transport}>
                    <SkipButton
                      direction="back"
                      seconds={settings.skipBack}
                      onPress={skipBack}
                    />
                    <PlayButton
                      playing={session.playing}
                      label={
                        session.playing ? t("player.pause") : t("player.play")
                      }
                      onPress={togglePlay}
                    />
                    <SkipButton
                      direction="forward"
                      seconds={settings.skipForward}
                      onPress={skipForward}
                    />
                  </View>
                )}
                <View style={styles.tools}>
                  {[
                    <SpeedTool key="speed" />,
                    <SleepTool key="sleep" />,
                    transcript && !beside && (
                      <Tool
                        key="transcript"
                        label={t("transcripts:readAlong.action")}
                        accessibilityLabel={t("transcripts:readAlong.action")}
                        selected={reads}
                        onPress={toggleText}
                      >
                        <PlatformSymbol
                          name="text.alignleft"
                          size={22}
                          color={colors.ink}
                        />
                      </Tool>
                    ),
                  ].map(
                    (tool) =>
                      tool && (
                        <View
                          key={tool.key}
                          style={
                            toolsInTwoRows(window.fontScale) && styles.halfRow
                          }
                        >
                          {tool}
                        </View>
                      ),
                  )}
                </View>
              </>
            )}
          </View>
          {beside && reads && (
            <View style={[styles.column, styles.half]}>{text}</View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

function ListeningStartBar({ bookId }: { bookId: string }) {
  const { t } = useTranslation("audiobooks");
  const palette = roomPalette(useColors());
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

/** For the controls that take a reader's palette. */
const roomPalette = (colors: Colors): Palette => ({
  page: colors.surface,
  ink: colors.ink,
  muted: colors.inkMuted,
  accent: colors.accent,
  tint: colors.accentTint,
  sheet: colors.raised,
  glass: colors.raised,
  line: colors.border,
  track: colors.border,
  statusBar: "light",
});

/** Below this the text scrolls with the page instead of getting smaller. */
const leastText = 200;

const themedStyles = themed((colors) =>
  StyleSheet.create({
    sheet: { flex: 1, backgroundColor: colors.surface },
    fill: { flexGrow: 1 },
    content: { flexGrow: 1, paddingTop: 12 },
    top: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginHorizontal: -8,
    },
    topEnd: { flexDirection: "row", alignItems: "center", gap: 4 },
    // On the unfolded iPhone Duo each half takes its side of the fold.
    beside: { flexDirection: "row", gap: 2 * sheetMargin, paddingTop: 12 },
    column: { gap: 12 },
    fillColumn: { flex: 1 },
    // Not by `flex: 1`: Yoga remembers what that came to in the column, a height,
    // and takes it for the width when the transcript arrives.
    half: { flexGrow: 1, flexShrink: 1, width: 0 },
    stage: { flex: 1, alignItems: "center", justifyContent: "center" },
    heading: { flexDirection: "row", alignItems: "center", gap: 14 },
    titles: { flex: 1, gap: 2 },
    chapter: {
      ...titleFont,
      fontSize: 23,
      lineHeight: 29,
      color: colors.ink,
    },
    trouble: {
      fontSize: 17,
      lineHeight: 23,
      fontWeight: "600",
      color: colors.ink,
    },
    title: { fontSize: 15, lineHeight: 20, color: colors.inkMuted },
    text: { flex: 1, minHeight: leastText },
    textWhileWriting: { minHeight: 0 },
    offers: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      // Kept free, so that a line that comes does not move the bookmark button.
      minHeight: 44,
      marginVertical: -6,
    },
    saved: { fontSize: 14, lineHeight: 19, color: colors.inkMuted },
    transport: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      justifyContent: "center",
      gap: 30,
      minHeight: 78,
    },
    finish: { flexGrow: 1 },
    tools: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "space-around",
      rowGap: 8,
    },
    halfRow: { width: "50%", alignItems: "center" },
  }),
);
