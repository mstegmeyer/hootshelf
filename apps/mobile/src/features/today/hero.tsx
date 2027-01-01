import { router } from "expo-router";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
} from "react-native-reanimated";
import { fileToOpen, isDownloaded } from "../../data/downloads.ts";
import { listWanted, type ReadingItem } from "../../data/reading.ts";
import { lightColors } from "../../theme.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useToday } from "../../use-today.ts";
import { cancelDownload, useDownloadProgress } from "../downloads/files.ts";
import { openFind } from "../find/open-find.ts";
import { useIsListening, useOpenAudiobook } from "../player/open-audiobook.ts";
import { useOpenFile } from "../reader/open-file.ts";
import { PageEdge } from "../reading/page-edge.tsx";
import { useReadingRefusal } from "../reading/refusal.ts";
import { useFinish } from "../reading/use-finish.ts";
import { useSession } from "../session/session.ts";
import { Chevron } from "../shell/chevron.tsx";
import { openBook, rootPath } from "../shell/chosen-book.ts";
import { feel } from "../shell/feel.ts";
import { mainButtonHeight } from "../shell/form-controls.tsx";
import { largeTextScale, pageMargin } from "../shell/layout.ts";
import { usePaneRoom } from "../shell/pane-room.ts";
import { roomOf } from "../shell/room.ts";
import { usePageSides } from "../shell/side-space.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { PlatformSymbol } from "../shell/symbol.tsx";
import { titleFont } from "../shell/title-font.ts";
import { useServerReachable } from "../sync/refresh.ts";
import { useWaitingIds, WaitingMark } from "../sync/waiting-mark.tsx";
import { AvatarButton } from "../you/avatar-button.tsx";
import { CoverPager, pagerStep } from "./cover-pager.tsx";
import { NeedsYouBell } from "./needs-you-bell.tsx";
import { followBook, isSettled, standOn, turnTo } from "./pager-math.ts";

/** The book the pager stands at, kept while the app runs. */
let keptBook: string | undefined;
const asked = new Set<(bookId: string) => void>();

/** Puts Today on a book, as one just started elsewhere. */
export function standAt(bookId: string) {
  keptBook = bookId;
  for (const listener of asked) listener(bookId);
}

const onRoom = lightColors.white;
const quiet = "rgba(255, 255, 255, 0.84)";

/** The head of Today in the colour of the book one reads. */
export function Hero({
  items,
  width,
  top,
  isPast,
}: {
  items: ReadingItem[];
  width: number;
  /** The status bar the colour reaches under. */
  top: number;
  /** Once the page is scrolled past it. */
  isPast: boolean;
}) {
  const ids = items.map((each) => each.book.id);
  const [kept, setMiddle] = useState(() =>
    followBook({ id: keptBook, at: 0, changes: 0 }, ids),
  );
  const middle = followBook(kept, ids);
  if (middle !== kept) setMiddle(middle);
  const latestIds = useRef(ids);
  latestIds.current = ids;
  useEffect(() => {
    const listener = (bookId: string) =>
      setMiddle((now) => standOn(now, bookId, latestIds.current));
    asked.add(listener);
    return () => {
      asked.delete(listener);
    };
  }, []);
  const index = middle.at;
  const item = items[index];
  const changedAt = useRef(Number.NEGATIVE_INFINITY);
  const shown = useRef(middle.changes);
  useLayoutEffect(() => {
    keptBook = middle.id;
    if (shown.current === middle.changes) return;
    shown.current = middle.changes;
    changedAt.current = performance.now();
  }, [middle]);
  const x = useSharedValue(index * pagerStep);
  const isReduced = useReducedMotion();
  // Only the server's address of a cover has its tone.
  const rooms = items.map((each) => roomOf(each.book.thumbnailUrl));
  const still = rooms[index] ?? lightColors.pine;
  usePaneRoom(isPast ? null : still);
  const sides = usePageSides();
  // Not in the style: the compiler lifts a callback without a closure out of
  // the worklet, and the UI thread cannot call it there.
  const stops = rooms.map((_, place) => place * pagerStep);
  const colored = useAnimatedStyle(() => ({
    backgroundColor:
      isReduced || rooms.length < 2
        ? still
        : interpolateColor(x.value, stops, rooms),
  }));

  const onIndex = useCallback(
    (next: number) => {
      const id = items[next]?.book.id;
      if (id === undefined) return;
      feel("tick");
      setMiddle((now) => turnTo(now, id, next));
    },
    [items],
  );

  return (
    <Animated.View
      style={[
        styles.hero,
        {
          paddingTop: top,
          paddingLeft: sides.left,
          paddingRight: sides.right,
        },
        colored,
      ]}
    >
      {/* What shows when the page is pulled down past its start. */}
      <Animated.View style={[styles.above, colored]} />
      <Head />
      {item ? (
        <>
          <CoverPager
            items={items}
            index={index}
            moved={middle.changes}
            width={width}
            x={x}
            onIndex={onIndex}
          />
          <OpenedBook
            key={item.id}
            item={item}
            room={still}
            takesFinish={() => isSettled(changedAt.current, performance.now())}
          />
        </>
      ) : (
        <NoBook />
      )}
    </Animated.View>
  );
}

/** The date and your picture; `color` is for a page without a book's colour. */
export function Head({ color }: { color?: string }) {
  const { i18n } = useTranslation();
  const today = useToday();
  const date = new Intl.DateTimeFormat(i18n.language, {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(today));
  return (
    <View style={styles.head}>
      <Text
        accessibilityRole="header"
        style={[styles.date, color !== undefined && { color }]}
      >
        {date}
      </Text>
      <View style={styles.buttons}>
        <NeedsYouBell color={color ?? onRoom} />
        <AvatarButton />
      </View>
    </View>
  );
}

function OpenedBook({
  item,
  room,
  takesFinish,
}: {
  item: ReadingItem;
  room: string;
  /** False just after the book has taken another's place. */
  takesFinish: () => boolean;
}) {
  const { t } = useTranslation(["today", "downloads", "sync", "common"]);
  const { t: tAudio } = useTranslation("audiobooks");
  const { fontScale } = useWindowDimensions();
  const refusalMessage = useReadingRefusal();
  const finish = useFinish();
  const waiting = useWaitingIds().readings.has(item.id);
  const reachable = useServerReachable();
  const openFile = useOpenFile();
  const openAudiobook = useOpenAudiobook();
  const { book } = item;
  const file = useLocalData((db) => fileToOpen(db, book.id));
  const listening = useIsListening(file?.fileId ?? "");
  const downloaded = useLocalData((db) =>
    file ? isDownloaded(db, file.fileId) : false,
  );
  const transfer = useDownloadProgress(file?.fileId ?? "");
  // A transfer of a file already on the device (a re-fetch) is not shown.
  const progress = downloaded ? null : transfer;
  const cannotStart = file !== null && !downloaded && !reachable && !listening;

  const label = !file
    ? t("logPages")
    : file.format !== "audio"
      ? t("read")
      : listening
        ? tAudio("player.pause")
        : t("listen");
  const press = () => {
    if (!file) {
      router.push({ pathname: "/progress", params: { bookId: book.id } });
    } else if (file.format === "audio") {
      openAudiobook(file);
    } else {
      openFile(file);
    }
  };
  const done = () => {
    if (!takesFinish()) return;
    const { refused } = finish(book, { status: "reading" });
    if (refused) {
      showSnackbar({ message: refusalMessage(refused), tone: "error" });
    }
  };

  return (
    <View style={styles.book}>
      <Pressable
        accessibilityRole="link"
        onPress={() => openBook(rootPath.today, book.id)}
        style={({ pressed }) => [styles.title, pressed && styles.pressed]}
      >
        <Text style={styles.titleText}>{book.title}</Text>
        <Chevron direction="right" color={quiet} />
      </Pressable>
      <PageEdge
        book={book}
        page={item.page}
        time={item.time}
        timeOnly={book.audiobookOnly}
        room={room}
      />
      {waiting && <WaitingMark />}
      <View
        style={[styles.actions, fontScale > largeTextScale && styles.stacked]}
      >
        {/* An audiobook can be streamed while it downloads. */}
        {(progress === null || file?.format === "audio") && (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: cannotStart }}
            disabled={cannotStart}
            onPress={press}
            style={({ pressed }) => [
              styles.main,
              pressed && styles.pressed,
              cannotStart && styles.dimmed,
            ]}
          >
            <Text style={[styles.mainText, { color: room }]}>{label}</Text>
          </Pressable>
        )}
        {progress !== null && file && (
          <View style={styles.loading}>
            <Text style={styles.loadingText}>
              {t("downloads:progress", {
                percent: Math.round(progress * 100),
              })}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => cancelDownload(file.fileId)}
              style={styles.cancel}
            >
              <Text style={styles.loadingText}>{t("common:form.cancel")}</Text>
            </Pressable>
          </View>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("finished")}
          onPress={done}
          style={({ pressed }) => [styles.round, pressed && styles.pressed]}
        >
          <PlatformSymbol name="checkmark" size={24} color={onRoom} contain />
        </Pressable>
      </View>
      {cannotStart && progress === null && (
        <Text style={styles.hint}>{t("sync:needsServer")}</Text>
      )}
    </View>
  );
}

/** With nothing open, the way to the next book. */
function NoBook() {
  const { t } = useTranslation("today");
  const userId = useSession().user?.id ?? "";
  const hasWanted = useLocalData(
    (db) => listWanted(db, userId).items.length > 0,
  );
  return (
    <View style={styles.none}>
      <Text accessibilityRole="header" style={styles.titleText}>
        {t("none.title")}
      </Text>
      {hasWanted && <Text style={styles.noneText}>{t("none.text")}</Text>}
      <Pressable
        accessibilityRole="button"
        onPress={() =>
          hasWanted ? router.navigate(rootPath.journal) : openFind()
        }
        style={({ pressed }) => [styles.choose, pressed && styles.pressed]}
      >
        <Text style={[styles.mainText, { color: lightColors.pine }]}>
          {t(hasWanted ? "none.choose" : "none.add")}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  // The sheet below lies over its lower edge.
  hero: { paddingBottom: 44 },
  above: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: "100%",
    height: 1000,
  },
  head: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: pageMargin,
  },
  date: {
    ...titleFont,
    flex: 1,
    fontSize: 21,
    lineHeight: 28,
    color: onRoom,
  },
  buttons: { flexDirection: "row" },
  book: { gap: 10, paddingHorizontal: pageMargin },
  title: {
    minHeight: 32,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  titleText: {
    ...titleFont,
    flexShrink: 1,
    fontSize: 23,
    lineHeight: 29,
    color: onRoom,
  },
  actions: { flexDirection: "row", gap: 10, marginTop: 6 },
  stacked: { flexDirection: "column", alignItems: "stretch" },
  main: {
    flexGrow: 1,
    minHeight: mainButtonHeight,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: mainButtonHeight / 2,
    backgroundColor: onRoom,
  },
  mainText: { fontSize: 17, lineHeight: 22, fontWeight: "600" },
  loading: {
    flexGrow: 1,
    minHeight: mainButtonHeight,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingHorizontal: 20,
    borderRadius: mainButtonHeight / 2,
    backgroundColor: "rgba(255, 255, 255, 0.18)",
  },
  loadingText: { fontSize: 16, lineHeight: 22, color: onRoom },
  cancel: { minHeight: 44, justifyContent: "center" },
  round: {
    width: mainButtonHeight,
    height: mainButtonHeight,
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: mainButtonHeight / 2,
    backgroundColor: "rgba(255, 255, 255, 0.18)",
  },
  dimmed: { opacity: 0.5 },
  pressed: { opacity: 0.7 },
  hint: { fontSize: 13, lineHeight: 18, color: quiet },
  none: { gap: 8, paddingHorizontal: pageMargin, paddingTop: 34 },
  noneText: { fontSize: 16, lineHeight: 22, color: quiet },
  choose: {
    minHeight: mainButtonHeight,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 12,
    borderRadius: mainButtonHeight / 2,
    backgroundColor: onRoom,
  },
});
