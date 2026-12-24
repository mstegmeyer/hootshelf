import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AccessibilityInfo,
  AppState,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import {
  SafeAreaInsetsContext,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { getBook } from "../../data/library.ts";
import { getMark } from "../../data/marks.ts";
import { isAtEnd } from "../../data/pages.ts";
import { positionToOpen, savePosition } from "../../data/positions.ts";
import { localDb } from "../../local-db.ts";
import { downloadedFileUri, holdFile } from "../downloads/files.ts";
import { syncQuickActions } from "../quick-actions/quick-actions.ts";
import { StartBar, useStartOffer } from "../reading/start-bar.tsx";
import { sendPositions } from "../reading/tracking.ts";
import { readerColumns } from "../shell/layout.ts";
import { usePaneWidth } from "../shell/pane-width.tsx";
import { syncWidget } from "../widget/widget.ts";
import { PageRibbon, useReaderBookmark } from "./bookmark.tsx";
import {
  BackTo,
  Capsule,
  CapsuleRow,
  ReaderButton,
  ScrubPanel,
  TopBar,
} from "./controls.tsx";
import { ReaderEngine } from "./engine.tsx";
import type { EngineHandle, Look, Place } from "./engine-types.ts";
import { FinishOffer } from "./finish-offer.tsx";
import { ReaderFooter } from "./footer.tsx";
import { sideMargin } from "./footer-bottom.ts";
import { useReaderHighlights } from "./highlights.tsx";
import { useReaderLook } from "./look.ts";
import { PdfEngine, pdfCanSearch } from "./pdf-engine";
import {
  closeReaderSession,
  jumpInReader,
  keepReaderControls,
  openReaderSession,
  readerCounted,
  readerJumping,
  readerLinking,
  readerMoved,
  readerReflowing,
  readerStartingOver,
  readerStillJumping,
  updateReaderSession,
  useReaderSession,
} from "./reader-session.ts";
import {
  logTurn,
  StartMenuButton,
  useIsReading,
  useReaderTracking,
  useStartReading,
} from "./tracking.tsx";

const openingSettlesMs = 1000;

export function ReaderScreen() {
  const { t } = useTranslation("reader");
  const { bookId, fileId, markId } = useLocalSearchParams<{
    bookId: string;
    fileId: string;
    markId?: string;
  }>();
  // Read once when the reader opens: an open reader does not jump.
  // A constant to key the effect that must run only at unmount.
  const [opened] = useState(() => ({ fileId }));
  const [book] = useState(() => getBook(localDb, bookId));
  const [uri] = useState(() => downloadedFileUri(fileId));
  const [start] = useState(() => positionToOpen(localDb, fileId));
  const [format] = useState(
    () => book?.files.find((file) => file.id === fileId)?.format ?? null,
  );
  const Engine = format === "pdf" ? PdfEngine : ReaderEngine;
  // Readium searches an EPUB on both platforms; a PDF is searched only where its engine can.
  const canSearch = format !== "pdf" || pdfCanSearch;
  const filePages = useRef<number | null>(null);
  const uncounted = useRef({ save: false, turned: false });
  const [failed, setFailed] = useState(false);

  const { palette, theme, settings } = useReaderLook();
  const columns = readerColumns(usePaneWidth());
  const { textSize, typeface, lineSpacing, margins } = settings;
  const { page, ink, accent } = palette;
  // The engine sends its preferences to the native view whenever this changes.
  const look = useMemo<Look>(
    () => ({
      textSize,
      theme,
      page,
      ink,
      mark: accent,
      typeface,
      lineSpacing,
      margins,
      columns,
    }),
    [
      textSize,
      theme,
      page,
      ink,
      accent,
      typeface,
      lineSpacing,
      margins,
      columns,
    ],
  );
  const [firstColumns] = useState<1 | 2>(columns);
  const session = useReaderSession();
  const controlsShown = session?.controlsShown ?? false;
  const engine = useRef<EngineHandle>(null);
  const screenReader = useRef(false);
  const controls = useRef(controlsShown);
  controls.current = controlsShown;

  useReaderTracking();
  const offer = useStartOffer(bookId);
  const startReading = useStartReading(bookId);
  const insets = useSafeAreaInsets();
  const barShown = offer.shown && Boolean(book && uri) && !failed;
  const reading = useIsReading(bookId);
  const title = book?.title ?? "";
  const pageCount = book?.pageCount ?? null;
  const sessionId = useRef<object | null>(null);
  // Before paint, so that a native view's first event finds the session.
  useLayoutEffect(() => {
    sessionId.current = openReaderSession(
      { bookId, fileId, title, pageCount, columns: firstColumns },
      () => engine.current,
    );
  }, [bookId, fileId, title, pageCount, firstColumns]);
  // Only at unmount: a changed dependency above must not close the reader.
  useEffect(() => {
    const release = holdFile(opened.fileId);
    return () => {
      release();
      if (sessionId.current) closeReaderSession(sessionId.current);
      void sendPositions();
      syncQuickActions();
      syncWidget();
    };
  }, [opened]);
  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "background") {
        void sendPositions();
        syncQuickActions();
        syncWidget();
      }
    });
    return () => listener.remove();
  }, []);
  useEffect(() => updateReaderSession({ columns }), [columns]);
  // A relayout (text size, typeface, line spacing, margins, the start bar or the room on screen) makes the engine
  // report a place that is not a page turn.
  const [size, setSize] = useState<{ width: number; height: number } | null>(
    null,
  );
  const reflowKey = size
    ? `${textSize}|${typeface}|${lineSpacing}|${margins}|${columns}|${size.width}|${size.height}|${barShown}`
    : null;
  const shownReflow = useRef<string | null>(null);
  useEffect(() => {
    if (reflowKey === null || shownReflow.current === reflowKey) return;
    const first = shownReflow.current === null;
    shownReflow.current = reflowKey;
    if (!first) readerReflowing();
  }, [reflowKey]);
  useEffect(() => {
    const keep = (on: boolean) => {
      screenReader.current = on;
      keepReaderControls(on);
    };
    AccessibilityInfo.isScreenReaderEnabled().then(keep);
    const subscription = AccessibilityInfo.addEventListener(
      "screenReaderChanged",
      keep,
    );
    return () => {
      subscription.remove();
      keepReaderControls(false);
    };
  }, []);

  const bookmark = useReaderBookmark(session, format);
  const highlights = useReaderHighlights(session, { theme, ink });

  // A bookmark chosen on the book's page: the reader opens where reading was
  // and goes there, which leaves the way back.
  const [chosen] = useState(() => markId && getMark(localDb, markId));
  const arrived = session?.place != null;
  useEffect(() => {
    if (!chosen || !arrived) return;
    // The first location can be the file's start, reported while the reader is
    // still on its way to the saved place: a jump made then gets lost on iOS.
    const timer = setTimeout(
      () => jumpInReader({ locator: chosen.locator }),
      openingSettlesMs,
    );
    return () => clearTimeout(timer);
  }, [chosen, arrived]);

  /** Keeps the place; its page is logged only once it is counted. */
  const keepPlace = (
    place: Place,
    { save, turned }: { save: boolean; turned: boolean },
  ) => {
    const counted = place.epub?.counted ?? true;
    uncounted.current = counted
      ? { save: false, turned: false }
      : { save, turned };
    if (save) {
      savePosition(localDb, fileId, {
        locator: place.locator,
        fraction: place.fraction,
      });
    }
    if (turned && counted) {
      logTurn(bookId, pageCount, place.fraction, filePages.current);
    }
  };

  const closeButton = (
    <ReaderButton
      label={t("close")}
      palette={palette}
      symbol="xmark"
      onPress={() => router.back()}
    />
  );

  return (
    <View
      style={[styles.screen, { backgroundColor: palette.page }]}
      onAccessibilityEscape={() => router.back()}
      onLayout={({ nativeEvent: { layout } }) =>
        setSize({ width: layout.width, height: layout.height })
      }
    >
      <Stack.Screen
        options={{
          statusBarHidden: !controlsShown,
          statusBarStyle: palette.statusBar,
          statusBarAnimation: "fade",
        }}
      />
      {/* The start bar takes the bottom inset, so what sits above it needs none. */}
      <SafeAreaInsetsContext.Provider
        value={barShown ? { ...insets, bottom: 0 } : insets}
      >
        <View style={styles.page}>
          {book && uri && !failed ? (
            <Engine
              ref={engine}
              uri={uri}
              start={start}
              look={look}
              hit={session?.hit ?? null}
              onReady={({ chapters, files, pages }) => {
                filePages.current = pages;
                updateReaderSession({
                  chapters,
                  files,
                  ...(pages !== null && { pageCount: pages }),
                });
              }}
              onJumping={readerLinking}
              onRestoring={readerJumping}
              onStartingOver={readerStartingOver}
              onReturning={readerReflowing}
              onLandingAgain={readerStillJumping}
              onMove={(place) => keepPlace(place, readerMoved(place))}
              onCounted={(place) => {
                readerCounted(place);
                keepPlace(place, uncounted.current);
              }}
              onPage={(shown) => updateReaderSession({ shown })}
              onVisibleRange={(range) =>
                updateReaderSession({ range, atEnd: isAtEnd(range) })
              }
              highlights={highlights.engine}
              onCenterTap={() => {
                if (!screenReader.current) {
                  updateReaderSession({ controlsShown: !controls.current });
                }
              }}
              onError={() => setFailed(true)}
            />
          ) : (
            <View style={styles.message}>
              <Text style={[styles.messageText, { color: palette.ink }]}>
                {t("cannotOpen")}
              </Text>
              {closeButton}
            </View>
          )}
          {controlsShown && (
            <Animated.View
              entering={FadeIn.duration(150)}
              exiting={FadeOut.duration(150)}
              style={StyleSheet.absoluteFill}
              pointerEvents="box-none"
            >
              <TopBar
                title={title}
                palette={palette}
                onClose={() => router.back()}
              >
                {(format !== "pdf" ||
                  bookmark.offered ||
                  (session?.chapters.length ?? 0) > 0) && (
                  <ReaderButton
                    label={t("contents")}
                    palette={palette}
                    symbol="list.bullet"
                    onPress={() => router.push("/reader-contents")}
                  />
                )}
                {canSearch && (
                  <ReaderButton
                    label={t("search")}
                    palette={palette}
                    symbol="magnifyingglass"
                    onPress={() => router.push("/reader-search")}
                  />
                )}
                {format !== "pdf" && (
                  <ReaderButton
                    label={t("look")}
                    palette={palette}
                    text="Aa"
                    onPress={() => router.push("/reader-look")}
                  />
                )}
                {!reading && <StartMenuButton palette={palette} />}
              </TopBar>
              {session && (
                <ScrubPanel
                  session={session}
                  palette={palette}
                  bookmark={bookmark.button}
                />
              )}
            </Animated.View>
          )}
          {session && !controlsShown && (
            <ReaderFooter session={session} palette={palette} />
          )}
          {!controlsShown && bookmark.button?.marked && (
            <PageRibbon color={palette.accent} />
          )}
          {session && (
            <CapsuleRow session={session}>
              {bookmark.notice && (
                <Capsule {...bookmark.notice} palette={palette} />
              )}
              {highlights.notice && (
                <Capsule {...highlights.notice} palette={palette} />
              )}
              <BackTo session={session} palette={palette} />
              <FinishOffer palette={palette} />
            </CapsuleRow>
          )}
        </View>
      </SafeAreaInsetsContext.Provider>
      {barShown && (
        <StartBar
          label={t("startReading")}
          dismissLabel={t("justLooking")}
          palette={palette}
          onStart={startReading}
          onDismiss={offer.dismiss}
          style={{
            paddingTop: 4,
            paddingBottom: Math.max(insets.bottom, 4),
            paddingLeft: sideMargin(20, insets.left),
            paddingRight: sideMargin(12, insets.right),
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  page: { flex: 1 },
  message: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
    padding: 32,
  },
  messageText: { fontSize: 17, textAlign: "center" },
});
