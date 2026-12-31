import {
  actionTimes,
  clock,
  digitsOnly,
  dragged,
  percent,
  stepped,
  toIsoDate,
} from "@hootshelf/core";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Keyboard,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  isAt,
  type Move,
  movePlace,
  type Place,
  undoMove,
} from "../../data/move-place.ts";
import { getMyReading } from "../../data/reading.ts";
import { localDb } from "../../local-db.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useSession } from "../session/session.ts";
import { announce } from "../shell/announce.tsx";
import { feel } from "../shell/feel.ts";
import { Ring } from "../shell/ring.tsx";
import { RefusalText } from "../shell/sheet.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { TouchHold } from "../shell/touch-hold";
import { saveChange } from "../sync/save-change.ts";
import { EdgeBar } from "./edge-bar.tsx";
import { EditButton } from "./edit-button.tsx";
import { isNextTick, isSidewaysDrag, typedPage } from "./page-drag.ts";
import { useReadingRefusal } from "./refusal.ts";
import { useFinish } from "./use-finish.ts";

const minute = 60_000;
/** A screen reader steps from page to page and never lets go of the bar. */
const lastStepAfter = 900;

/**
 * The place reached in a book that is being read, changed where it stands: its
 * bar is dragged and its number typed. "Undo" then stands beside the number
 * for a while, and in a message at the bottom when this is gone by then. The
 * pencil opens the progress sheet, which also takes over what this cannot
 * save: a place below another entry of today.
 */
export function PageEdge({
  book,
  page,
  time,
  timeOnly,
  swipesBack = false,
}: {
  book: {
    id: string;
    title: string;
    pageCount: number | null;
    duration: number | null;
  };
  page: number | null;
  time: number | null;
  /** There is nothing but the audiobook, and so no page to be on. */
  timeOnly: boolean;
  /** The page around it closes with a swipe to the right, wherever it starts. */
  swipesBack?: boolean;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["reading", "common"]);
  const refusalMessage = useReadingRefusal();
  const finish = useFinish({ from: "page" });
  const userId = useSession().user?.id ?? "";

  const inTime = time !== null || (page === null && timeOnly);
  const reached = inTime ? time : page;
  const total = (inTime ? book.duration : book.pageCount) ?? 0;
  const edge = { total, grain: inTime ? minute : 1 };

  /** Where a finger or a screen reader has moved it, until that is saved. */
  const [moved, setMoved] = useState<number | null>(null);
  const [held, setHeld] = useState(false);
  const [typed, setTyped] = useState<string | null>(null);
  const [lastMove, setLastMove] = useState<Move | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const shown = moved ?? reached;
  const isChanging = moved !== null || held || typed !== null;
  // The sheet, or the same book beside the list, may have moved it since.
  const undoable =
    lastMove && isAt({ page, time }, lastMove.to) ? lastMove : null;

  const placeText = (value: number) => {
    if (inTime) {
      const at = clock(value);
      return total ? t("timeOf", { time: at, total: clock(total) }) : at;
    }
    return total
      ? t("pageOf", { page: value, total })
      : t("page", { page: value });
  };
  const words = shown === null ? t("book.noProgress") : placeText(shown);

  const openSheet = (place?: Place) =>
    router.push({
      pathname: "/progress",
      params: { bookId: book.id, ...place },
    });

  const save = (to: Place): Move | null => {
    let move = null as Move | null;
    const refused = saveChange((db, actor) => {
      move = movePlace(db, actor, {
        bookId: book.id,
        date: toIsoDate(new Date()),
        to,
        last: undoable,
      });
    });
    if (refused) {
      setProblem(
        refusalMessage(refused, book.pageCount ?? undefined, book.duration),
      );
    } else if (move) {
      setLastMove(move);
    } else {
      openSheet(to);
    }
    return move;
  };

  const takeBack = (move: Move) => {
    setLastMove(null);
    const refused = saveChange((db, actor) =>
      undoMove(db, actor, {
        bookId: book.id,
        date: toIsoDate(new Date()),
        move,
      }),
    );
    if (refused) {
      showSnackbar({ message: refusalMessage(refused), tone: "error" });
    } else {
      announce(t("common:action.undone"));
    }
  };

  const saveMoved = (): Move | null => {
    setMoved(null);
    setHeld(false);
    if (moved === null || moved === (reached ?? 0)) return null;
    return save(inTime ? { time: moved } : { page: moved });
  };

  const saveTyped = (): Move | null => {
    const text = latest.current.typed;
    // The field also loses the focus by going away, and would save again.
    latest.current.typed = null;
    setTyped(null);
    if (text === null) return null;
    const asked = typedPage(text, { page, pageCount: book.pageCount });
    if (typeof asked === "object") return save(asked);
    if (asked === "beyond") {
      setProblem(t("progress.beyondLastPage", { count: total }));
    }
    if (asked === "last") {
      const { refused } = finish(book, { status: "reading" });
      if (refused) setProblem(refusalMessage(refused));
    }
    return null;
  };

  const leave = () => {
    const unsaved = held ? null : (saveTyped() ?? saveMoved());
    const move = unsaved ?? undoable;
    const now = getMyReading(localDb, userId, book.id)?.current;
    if (!move || now?.status !== "reading" || !isAt(now, move.to)) return;
    showSnackbar({
      message:
        "page" in move.to
          ? t("movedToast.page", { title: book.title, page: move.to.page })
          : t("movedToast.time", {
              title: book.title,
              time: clock(move.to.time),
            }),
      action: {
        label: t("common:action.undo"),
        onPress: () => takeBack(move),
      },
      undoMs: actionTimes.undo,
    });
  };

  const barWidth = useRef(0);
  const start = useRef({ from: 0, tick: 0 });
  const grab = () => {
    const from = shown ?? 0;
    start.current = { from, tick: from };
    setProblem(null);
    setMoved(from);
    setHeld(true);
  };
  const drag = (dx: number) => {
    const to = dragged(start.current.from, dx / barWidth.current, edge);
    if (isNextTick(to, start.current.tick, total)) {
      start.current.tick = to;
      feel("tick");
    }
    setMoved(to);
  };
  const letGo = () => {
    setMoved(null);
    setHeld(false);
  };

  const latest = useRef({ typed, grab, drag, letGo, saveMoved, leave });
  latest.current = { typed, grab, drag, letGo, saveMoved, leave };

  // Only a finger that has gone sideways: a tap changes nothing, and one that
  // goes down scrolls the page.
  const responder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_event, gesture) =>
        barWidth.current > 0 && isSidewaysDrag(gesture),
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => latest.current.grab(),
      onPanResponderMove: (_event, gesture) => latest.current.drag(gesture.dx),
      onPanResponderRelease: () => latest.current.saveMoved(),
      // The system took the touch: go back to where it was.
      onPanResponderTerminate: () => latest.current.letGo(),
    }),
  ).current;

  useEffect(() => () => latest.current.leave(), []);

  useEffect(() => {
    if (moved === null || held) return;
    const timer = setTimeout(() => latest.current.saveMoved(), lastStepAfter);
    return () => clearTimeout(timer);
  }, [moved, held]);

  // Waits while the place is being changed, so that a correction begun in time
  // still takes over the entry it corrects.
  useEffect(() => {
    if (!lastMove || isChanging) return;
    const timer = setTimeout(() => setLastMove(null), actionTimes.undo);
    return () => clearTimeout(timer);
  }, [lastMove, isChanging]);

  const isTyping = typed !== null;
  // Android's Back only hides the keyboard, and the field keeps the focus.
  useEffect(() => {
    if (!isTyping || process.env.EXPO_OS !== "android") return;
    const hidden = Keyboard.addListener("keyboardDidHide", () => {
      latest.current.typed = null;
      setTyped(null);
    });
    return () => hidden.remove();
  }, [isTyping]);

  // The swipe would win over the bar. Held, the touch does not scroll the page
  // on iOS either, so it is only held where there is such a swipe.
  const Strip = swipesBack && total > 0 ? TouchHold : View;
  return (
    <View>
      <Strip {...(total > 0 && responder.panHandlers)} style={styles.strip}>
        {total > 0 && (
          // Beneath the buttons, which a screen reader then finds on top.
          <View
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={t(
              inTime ? "progress.unitTime" : "progress.unitPage",
            )}
            accessibilityValue={{ text: words }}
            accessibilityActions={[
              { name: "increment" },
              { name: "decrement" },
            ]}
            onAccessibilityAction={({ nativeEvent: { actionName } }) => {
              const key =
                actionName === "increment" ? "ArrowRight" : "ArrowLeft";
              setMoved(stepped(shown ?? 0, key, edge));
            }}
            style={StyleSheet.absoluteFill}
          />
        )}
        <View style={styles.line}>
          {typed === null ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t(inTime ? "progress.time" : "progress.page")}
              accessibilityValue={{ text: words }}
              onPress={() => {
                // A time takes three fields, which the sheet has.
                if (inTime) return openSheet();
                setProblem(null);
                setTyped(String(shown ?? ""));
              }}
              style={({ pressed }) => [
                styles.number,
                pressed && styles.pressed,
              ]}
            >
              <Text style={shown === null ? styles.nothing : styles.place}>
                {words}
              </Text>
            </Pressable>
          ) : (
            <PageField
              value={typed}
              total={total}
              onChange={setTyped}
              onLeave={saveTyped}
            />
          )}
          <View style={styles.beside}>
            {undoable && !isChanging ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("common:action.about", {
                  word: t("common:action.undo"),
                  about: book.title,
                })}
                onPress={() => takeBack(undoable)}
                style={({ pressed }) => [
                  styles.undo,
                  pressed && styles.pressed,
                ]}
              >
                <Ring phase="undo" color={colors.accent} />
                <Text style={styles.undoText}>{t("common:action.undo")}</Text>
              </Pressable>
            ) : (
              <>
                {shown !== null && total > 0 && (
                  <Text style={styles.percent}>
                    {t("percent", { percent: percent(shown, total) })}
                  </Text>
                )}
                <View style={styles.pencil}>
                  <EditButton
                    label={t("book.updateProgress")}
                    onPress={() => openSheet()}
                  />
                </View>
              </>
            )}
          </View>
        </View>
        {total > 0 && (
          <EdgeBar
            share={Math.min(1, (shown ?? 0) / total)}
            held={held}
            place={inTime ? clock(shown ?? 0) : t("page", { page: shown ?? 0 })}
            onWidth={(width) => {
              barWidth.current = width;
            }}
          />
        )}
      </Strip>
      <RefusalText message={problem} />
    </View>
  );
}

/** Stands where the number is within its words, which stay. */
const numberHere = "\n";

/**
 * The number of the page as a field in its place. No return key: on iOS React
 * Native would add a bar with a Done button above the number pad, and leaving
 * the field saves.
 */
function PageField({
  value,
  total,
  onChange,
  onLeave,
}: {
  value: string;
  total: number;
  onChange: (value: string) => void;
  onLeave: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("reading");
  const [before = "", after = ""] = (
    total
      ? t("pageOf", { page: numberHere, total })
      : t("page", { page: numberHere })
  ).split(numberHere);
  const digits = Math.max(value.length, String(total || 9999).length);
  return (
    <View style={styles.typing}>
      <Text style={styles.place}>{before.trim()}</Text>
      <View style={styles.field}>
        <Text
          accessible={false}
          importantForAccessibility="no"
          style={[styles.place, styles.widest]}
        >
          {"0".repeat(digits)}
        </Text>
        <TextInput
          accessibilityLabel={t("progress.page")}
          value={value}
          onChangeText={(text) => onChange(digitsOnly(text))}
          onBlur={onLeave}
          keyboardType="number-pad"
          maxLength={6}
          selectTextOnFocus
          autoFocus
          style={styles.input}
        />
      </View>
      <Text style={styles.place}>{after.trim()}</Text>
    </View>
  );
}

const lineHeight = 22;
const target = process.env.EXPO_OS === "android" ? 48 : 44;
// How far touches count beyond the line, mostly above it: the bar is below.
const below = 8;
const above = target - lineHeight - below;
const beside = 12;
/** Taller for the finger only: what is around it stays where it was. */
const reach = {
  marginTop: -above,
  paddingTop: above,
  marginBottom: -below,
  paddingBottom: below,
};

const themedStyles = themed((colors) => {
  const place = {
    fontSize: 15,
    lineHeight,
    fontWeight: "600",
    color: colors.ink,
    fontVariant: ["tabular-nums"],
  } as const;
  return StyleSheet.create({
    strip: {
      ...reach,
      marginHorizontal: -beside,
      paddingHorizontal: beside,
      gap: 8,
    },
    line: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      columnGap: 12,
    },
    number: { ...reach, flexShrink: 1 },
    pressed: { opacity: 0.5 },
    place,
    nothing: { fontSize: 13, lineHeight, color: colors.inkMuted },
    beside: {
      flexShrink: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      marginLeft: "auto",
    },
    percent: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.inkMuted,
      fontVariant: ["tabular-nums"],
    },
    pencil: { marginVertical: (lineHeight - 44) / 2 },
    undo: {
      ...reach,
      flexShrink: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    undoText: {
      flexShrink: 1,
      fontSize: 14.5,
      lineHeight,
      fontWeight: "600",
      color: colors.accent,
    },
    typing: {
      flexShrink: 1,
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      columnGap: 4,
    },
    field: {
      marginBottom: -2,
      borderBottomWidth: 2,
      borderBottomColor: colors.accent,
    },
    widest: { opacity: 0 },
    input: {
      ...StyleSheet.absoluteFill,
      padding: 0,
      fontSize: place.fontSize,
      fontWeight: place.fontWeight,
      fontVariant: ["tabular-nums"],
      color: colors.ink,
      textAlign: "center",
      // Android centres it neither by itself nor with room for accents.
      textAlignVertical: "center",
      includeFontPadding: false,
    },
  });
});
