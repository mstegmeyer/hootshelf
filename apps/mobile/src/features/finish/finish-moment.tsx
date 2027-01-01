import {
  audiobookOnly,
  maxReviewNote,
  momentTexts,
  type undoFinish,
} from "@hootshelf/core";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getBook } from "../../data/library.ts";
import { finishBook, type RefusalCode } from "../../data/queue.ts";
import { formatsToAsk } from "../../data/read-format.ts";
import { getMyReading, nextBooks } from "../../data/reading.ts";
import { statistics } from "../../data/statistics.ts";
import { useFormat } from "../../format.ts";
import { localDb } from "../../local-db.ts";
import { lightColors } from "../../theme.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useToday } from "../../use-today.ts";
import { BookCover } from "../books/book-cover.tsx";
import { chooseStatus, dropClearing } from "../reading/clear-status.ts";
import { useReadingRefusal } from "../reading/refusal.ts";
import { takeBack } from "../reading/take-back.ts";
import { useErrorMessage } from "../server/call.ts";
import { useSession } from "../session/session.ts";
import { AlertText } from "../shell/announce.tsx";
import { DateChip } from "../shell/date-chip.tsx";
import { feel } from "../shell/feel.ts";
import { mainButtonHeight, SpringPressable } from "../shell/form-controls.tsx";
import { useKeyboardTop } from "../shell/keyboard-top.ts";
import { readableColumn } from "../shell/layout.ts";
import { useCloseWhileOpen } from "../shell/only-while-open.ts";
import { Arc, Ring } from "../shell/ring.tsx";
import { roomColors, roomOf } from "../shell/room.ts";
import { SegmentedControl } from "../shell/segmented-control.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { titleFont } from "../shell/title-font.ts";
import { useSyncState } from "../sync/refresh.ts";
import { standAt } from "../today/hero.tsx";
import { RatingStars, SavedLine, useReadingChoices } from "./choices.tsx";
import { NextBooks } from "./next-books.tsx";

const gold = "#ffc766";
const quiet = "rgba(255, 255, 255, 0.84)";
const coverWidth = 106;
const ringWidth = 54;

/** The screen for a book that was just finished: every choice is kept at once. */
export function FinishMoment() {
  const params = useLocalSearchParams<{
    bookId: string;
    readingId: string;
    undo?: string;
  }>();
  const { bookId, readingId } = params;
  const undo: ReturnType<typeof undoFinish> = params.undo
    ? JSON.parse(params.undo)
    : null;
  const { t } = useTranslation(["finish", "reading", "library", "common"]);
  const format = useFormat();
  const refusalMessage = useReadingRefusal();
  const errorMessage = useErrorMessage();
  const today = useToday();
  const insets = useSafeAreaInsets();
  const keyboardTop = useKeyboardTop();
  const scroll = useRef<ScrollViewInstance>(null);
  const noteTop = useRef(0);
  const isTyping = useRef(false);
  const { reopenKeepsReview } = useSyncState();
  const userId = useSession().user?.id ?? "";
  const book = useLocalData((db) => getBook(db, bookId, userId));
  const mine = useLocalData((db) => getMyReading(db, userId, bookId))?.current;
  // Nothing here writes to another read-through than the one finished.
  const current =
    mine?.id === readingId && mine.status === "read" ? mine : null;
  const year = Number((current?.endedOn ?? today).slice(0, 4));
  const stats = useLocalData((db) => statistics(db, userId, year, today));
  const [formats] = useState(() => formatsToAsk(localDb, userId, bookId));
  const [next] = useState(
    () => nextBooks(localDb, userId, bookId)?.items ?? [],
  );
  const [chosen, setChosen] = useState<string | null>(null);
  const {
    change,
    review,
    note,
    typeNote,
    keepNote,
    saved,
    problem,
    setProblem,
  } = useReadingChoices(bookId, readingId, current?.note);
  const [isTakingBack, setTakingBack] = useState(false);
  const isClosed = useRef(false);
  const isBusy = useRef(false);
  const leave = useCloseWhileOpen();

  useEffect(() => {
    isClosed.current = false;
    // Also left by Android's Back.
    return () => {
      isClosed.current = true;
    };
  }, []);
  useEffect(() => feel("done"), []);

  const close = () => {
    if (isClosed.current) return;
    isClosed.current = true;
    leave();
  };
  const isGone = !book;
  // biome-ignore lint/correctness/useExhaustiveDependencies: closes once
  useEffect(() => {
    if (isGone) close();
  }, [isGone]);
  if (!book) return null;

  const room = roomOf(book.coverUrl ?? book.thumbnailUrl);
  const colors = roomColors(room);

  const saveDay = (day: string | null) => {
    if (!current || day === current.endedOn) return null;
    dropClearing(bookId);
    change("day", (db, actor) => finishBook(db, actor, { bookId, date: day }));
    return null;
  };

  /** Says a refusal here, or at the bottom once this screen is gone. */
  const tell = (message: string) => {
    if (isClosed.current) showSnackbar({ message, tone: "error" });
    else setProblem({ control: null, text: message });
  };

  const done = () => {
    if (isClosed.current) return;
    keepNote();
    if (chosen) {
      let refused = null as RefusalCode | null;
      chooseStatus(chosen, "reading", (answer) => {
        refused = answer;
        if (answer && isClosed.current) {
          showSnackbar({ message: refusalMessage(answer), tone: "error" });
        }
      });
      if (refused) return tell(refusalMessage(refused));
      standAt(chosen);
    }
    close();
  };

  const reopen = async () => {
    if (!undo || isBusy.current || isClosed.current) return;
    isBusy.current = true;
    keepNote();
    setTakingBack(true);
    try {
      const refused = await takeBack(bookId, readingId, undo);
      if (refused) tell(refusalMessage(refused));
      else close();
    } catch (error) {
      tell(errorMessage(error as Error));
    }
    setTakingBack(false);
    isBusy.current = false;
  };
  const notFinished = () => {
    // A server before 1.3 removes both with the reopening.
    const losesReview =
      !reopenKeepsReview &&
      (current?.rating != null || current?.note != null || note.trim() !== "");
    if (!losesReview) return void reopen();
    Alert.alert(
      t("reading:book.notFinishedTitle"),
      t("reading:book.notFinishedText"),
      [
        { text: t("common:form.cancel"), style: "cancel" },
        {
          text: t("reading:book.notFinished"),
          style: "destructive",
          onPress: () => void reopen(),
        },
      ],
    );
  };

  const endedOn = current?.endedOn ?? null;
  const since =
    current?.startedOn && current.startedOn !== endedOn
      ? format.shortDay(current.startedOn, today)
      : null;
  const isHeard =
    current?.format === "audiobook" ||
    (!current?.format && audiobookOnly(book));
  const amount = () => {
    if (isHeard) {
      if (!book.duration) return null;
      const length = format.length(book.duration);
      return since ? t("timeSince", { length, date: since }) : length;
    }
    if (!book.pageCount) return null;
    return since
      ? t("pagesSince", { count: book.pageCount, date: since })
      : t("pages", { count: book.pageCount });
  };

  const dayBefore = new Date(`${today}T12:00:00Z`);
  dayBefore.setUTCDate(dayBefore.getUTCDate() - 1);
  const dayLabel =
    endedOn === null
      ? t("dayUnknown")
      : endedOn === today
        ? t("finishedToday")
        : endedOn === dayBefore.toISOString().slice(0, 10)
          ? t("finishedYesterday")
          : t("finishedOn", { date: format.shortDay(endedOn, today) });

  const count = momentTexts({
    books: stats?.booksFinished ?? 0,
    goal: stats?.goal?.books?.target ?? null,
    dated: endedOn !== null,
  });
  const goalLine =
    count?.goal &&
    (count.goal.kind === "reached"
      ? t("goalReached")
      : count.goal.kind === "over"
        ? t("goalOver", { count: count.goal.books })
        : t("goalLeft", {
            count: count.goal.books,
            goal: stats?.goal?.books?.target,
          }));

  const savedLine = (control: typeof saved) => (
    <SavedLine shown={saved === control} color={colors.ink} />
  );

  const facts = amount();
  return (
    <View style={[styles.room, { backgroundColor: room }]}>
      <ScrollView
        ref={scroll}
        style={styles.scroll}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        // The keyboard takes room from below, maybe that of the note.
        onLayout={() => {
          if (!isTyping.current) return;
          scroll.current?.scrollTo({ y: noteTop.current - insets.top });
        }}
        contentContainerStyle={[
          styles.content,
          {
            // iOS adds the top itself.
            paddingTop:
              process.env.EXPO_OS === "android" ? insets.top + 24 : 24,
            paddingLeft: insets.left + 20,
            paddingRight: insets.right + 20,
          },
        ]}
      >
        <View style={[styles.column, readableColumn]}>
          <ShuttingCover>
            <BookCover
              id={book.id}
              title={book.title}
              authors={book.authors}
              thumbnailUrl={book.thumbnailUrl}
              coverUrl={book.coverUrl}
              size="grid"
              width={coverWidth}
            />
          </ShuttingCover>
          <Text accessibilityRole="header" style={styles.title}>
            {t("title", { title: book.title })}
          </Text>
          {facts && <Text style={styles.text}>{facts}</Text>}
          <RatingStars
            rating={current?.rating ?? null}
            onChange={(rating) => review("stars", { rating })}
            on={gold}
            off="rgba(255, 255, 255, 0.6)"
          />
          {savedLine("stars")}
          {formats.length > 1 && (
            <View style={styles.stretch}>
              <Text style={styles.label}>{t("reading:format.question")}</Text>
              <SegmentedControl
                label={t("reading:format.question")}
                value={current?.format ?? undefined}
                options={formats.map((value) => ({
                  value,
                  label: t(`library:format.${value}`),
                }))}
                onChange={(value) => review("format", { format: value })}
                readerDark
              />
              {savedLine("format")}
            </View>
          )}
          <TextInput
            // Empty, the placeholder names the field.
            accessibilityLabel={note ? t("note") : undefined}
            placeholder={t("note")}
            placeholderTextColor="rgba(255, 255, 255, 0.8)"
            selectionColor={colors.ink}
            value={note}
            onChangeText={typeNote}
            onLayout={({ nativeEvent }) => {
              noteTop.current = nativeEvent.layout.y;
            }}
            onFocus={() => {
              isTyping.current = true;
            }}
            onBlur={() => {
              isTyping.current = false;
              keepNote();
            }}
            maxLength={maxReviewNote}
            multiline
            style={styles.field}
          />
          {savedLine("note")}
          <DateChip
            value={endedOn}
            label={dayLabel}
            min={current?.startedOn ?? undefined}
            max={today}
            unknown
            save={saveDay}
            colors={colors}
          />
          {savedLine("day")}
          {count && (
            <View style={styles.goal}>
              {stats?.goal?.books && (
                <FillingRing
                  share={Math.min(1, count.count / stats.goal.books.target)}
                />
              )}
              <View style={styles.goalWords}>
                <Text style={styles.count}>
                  {t("inYear", { count: count.count, year })}
                </Text>
                {goalLine && <Text style={styles.goalText}>{goalLine}</Text>}
              </View>
            </View>
          )}
          {next.length > 0 && (
            <NextBooks books={next} chosen={chosen} onChoose={setChosen} />
          )}
          {undo && (
            <Pressable
              accessibilityRole="button"
              onPress={notFinished}
              style={({ pressed }) => [styles.plain, pressed && styles.pressed]}
            >
              {isTakingBack && <Ring phase="working" color={colors.ink} />}
              <Text style={styles.plainText}>
                {t("reading:book.notFinished")}
              </Text>
            </Pressable>
          )}
        </View>
      </ScrollView>
      {/* Stays in sight, above the keyboard too. */}
      <View
        style={[
          styles.foot,
          {
            paddingBottom:
              keyboardTop > 0 ? keyboardTop + 8 : insets.bottom + 12,
            paddingLeft: insets.left + 20,
            paddingRight: insets.right + 20,
          },
        ]}
      >
        <View style={[styles.stretch, readableColumn]}>
          {problem && (
            <AlertText style={styles.problem}>{problem.text}</AlertText>
          )}
          <SpringPressable
            label={doneLabel()}
            onPress={done}
            style={styles.done}
            pressedStyle={styles.pressed}
          >
            <Text numberOfLines={3} style={[styles.doneText, { color: room }]}>
              {doneLabel()}
            </Text>
          </SpringPressable>
        </View>
      </View>
    </View>
  );

  function doneLabel() {
    const title = next.find((other) => other.bookId === chosen)?.title;
    return title ? t("doneAndStart", { title }) : t("done");
  }
}

/** The cover shuts once while the screen opens. */
function ShuttingCover({ children }: { children: React.ReactNode }) {
  const angle = useSharedValue(0);
  const turned = useAnimatedStyle(() => ({
    transform: [{ perspective: 900 }, { rotateY: `${angle.value}deg` }],
  }));
  useEffect(() => {
    angle.value = withSequence(
      withTiming(-58, { duration: 304, easing: Easing.in(Easing.ease) }),
      withTiming(0, { duration: 456, easing: Easing.out(Easing.ease) }),
    );
  }, [angle]);
  return (
    <Animated.View style={[styles.cover, turned]}>{children}</Animated.View>
  );
}

/** The share of the year's goal, which fills as the screen opens. */
function FillingRing({ share }: { share: number }) {
  const filled = useSharedValue(0);
  useEffect(() => {
    filled.value = withTiming(share, {
      duration: 900,
      easing: Easing.out(Easing.cubic),
    });
  }, [share, filled]);
  return (
    <View style={styles.ring}>
      <View style={styles.track} />
      <Arc share={filled} color={gold} size={ringWidth} line={5} />
    </View>
  );
}

const white = lightColors.white;
const styles = StyleSheet.create({
  room: { flex: 1 },
  scroll: { flex: 1 },
  content: { alignItems: "center", paddingBottom: 16 },
  foot: { alignItems: "center", paddingTop: 8 },
  column: { alignItems: "center", gap: 6 },
  stretch: { alignSelf: "stretch", gap: 4 },
  cover: { transformOrigin: "left", marginBottom: 8 },
  title: {
    ...titleFont,
    fontSize: 31,
    lineHeight: 38,
    textAlign: "center",
    color: white,
  },
  text: { fontSize: 15, lineHeight: 20, textAlign: "center", color: quiet },
  label: { fontSize: 14, lineHeight: 19, textAlign: "center", color: quiet },
  field: {
    alignSelf: "stretch",
    minHeight: 50,
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 14,
    borderRadius: 12,
    backgroundColor: "rgba(255, 255, 255, 0.14)",
    fontSize: 16,
    color: white,
    textAlignVertical: "top",
  },
  goal: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
    marginVertical: 8,
  },
  goalWords: { flexShrink: 1 },
  count: { fontSize: 17, lineHeight: 23, fontWeight: "600", color: white },
  goalText: { fontSize: 15, lineHeight: 20, color: quiet },
  ring: { width: ringWidth, height: ringWidth },
  track: {
    ...StyleSheet.absoluteFill,
    borderRadius: ringWidth / 2,
    borderWidth: 5,
    borderColor: gold,
    opacity: 0.25,
  },
  problem: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "600",
    textAlign: "center",
    color: white,
  },
  done: {
    minHeight: mainButtonHeight,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: white,
  },
  doneText: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: "600",
    textAlign: "center",
  },
  pressed: { opacity: 0.7 },
  plain: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: 44,
  },
  plainText: { fontSize: 16, lineHeight: 21, color: white },
});
