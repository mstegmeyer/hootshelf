import { clock, digitsOnly } from "@hootshelf/core";
import { useEffect, useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputInstance,
  useWindowDimensions,
  View,
} from "react-native";
import { useFormat } from "../../format.ts";
import { type Colors, lightColors } from "../../theme.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { usePlayerSession } from "../player/player-session.ts";
import { useIsBeside } from "../shell/pane-width.tsx";
import { Ring } from "../shell/ring.tsx";
import { roomColors } from "../shell/room.ts";
import { RefusalText } from "../shell/sheet.tsx";
import { TouchHold } from "../shell/touch-hold";
import { EdgeBar } from "./edge-bar.tsx";
import { EditButton } from "./edit-button.tsx";
import { type MovableBook, usePageMoves } from "./use-page-moves.ts";

/** Stands for the place in a text that is taken apart around it. */
const gap = "\n";
/** From this width on, the web too has room for the total beside "Undo". */
const roomyWidth = 448;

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
  room,
}: {
  book: MovableBook;
  page: number | null;
  time: number | null;
  /** There is nothing but the audiobook, and so no page to be on. */
  timeOnly: boolean;
  /** The colour of the room it stands on, which also says what is left. */
  room?: string;
}) {
  const appColors = useColors();
  const themedSheet = useThemed(themedStyles);
  const colors = room ? roomColors(room) : appColors;
  const styles = room ? sheet(colors) : themedSheet;
  const format = useFormat();
  const { t } = useTranslation(["reading", "common", "today"]);
  const { fontScale } = useWindowDimensions();
  const session = usePlayerSession();
  // What is heard is logged only once a minute.
  const heard =
    session?.playing && session.bookId === book.id ? session.time : 0;
  const {
    inTime,
    total,
    shown,
    placeText,
    percent,
    held,
    typed,
    problem,
    canUndo,
    moves,
    step,
    panHandlers,
    barWidth,
    setBarWidth,
  } = usePageMoves({
    book,
    page,
    time:
      heard > 0 && (time !== null || timeOnly)
        ? Math.max(time ?? 0, heard)
        : time,
    timeOnly,
  });

  const words = placeText(shown);
  const left = Math.max(0, total - shown);
  const remaining =
    room && total > 0
      ? inTime
        ? t("today:timeToGo", { time: clock(left) })
        : t("today:pagesToGo", { count: left, value: format.number(left) })
      : null;
  const [before = "", after = ""] = placeText(gap).split(gap);
  const number = inTime ? clock(shown) : String(shown);
  const isRoomy = barWidth >= roomyWidth * fontScale;
  // Large text needs less of it, and "Undo" may stand right under the number.
  const slop = {
    top: Math.max(0, target - lineHeight * fontScale - reach.bottom),
    bottom: reach.bottom,
  };

  const Strip = total > 0 ? TouchHold : View;
  return (
    <View>
      <Strip
        {...(total > 0 && { ...panHandlers, sideways: true })}
        style={styles.strip}
      >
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
            onAccessibilityAction={({ nativeEvent: { actionName } }) =>
              step(actionName === "increment" ? "ArrowRight" : "ArrowLeft")
            }
            style={StyleSheet.absoluteFill}
          />
        )}
        <View style={styles.line}>
          <View style={styles.words}>
            {typed === null ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t(
                  inTime ? "progress.time" : "progress.page",
                )}
                accessibilityValue={{ text: words }}
                // A time takes three fields, which the sheet has.
                onPress={inTime ? moves.toSheet : moves.open}
                hitSlop={slop}
                style={({ pressed }) => [
                  styles.number,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.place}>
                  {canUndo && !isRoomy ? before + number : words}
                </Text>
              </Pressable>
            ) : (
              <PageField
                before={before}
                value={typed}
                after={after}
                digits={String(total || 9999).length}
                onChange={moves.type}
                onLeave={moves.settle}
                onCancel={moves.close}
                styles={styles}
                room={room}
              />
            )}
            {canUndo ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("common:action.about", {
                  word: t("common:action.undo"),
                  about: book.title,
                })}
                onPress={moves.undo}
                hitSlop={slop}
                style={({ pressed }) => [
                  styles.undo,
                  pressed && styles.pressed,
                ]}
              >
                <Ring phase="undo" color={colors.accent} />
                <Text style={styles.undoText}>{t("common:action.undo")}</Text>
              </Pressable>
            ) : (
              percent !== null && (
                <Text style={styles.percent}>
                  {remaining ?? t("percent", { percent })}
                </Text>
              )
            )}
          </View>
          <View style={styles.pencil}>
            <EditButton
              color={room && colors.ink}
              label={t("book.updateProgress")}
              onPress={moves.toSheet}
            />
          </View>
        </View>
        {total > 0 && (
          <EdgeBar
            share={Math.min(1, shown / total)}
            held={held}
            place={inTime ? number : t("page", { page: shown })}
            onWidth={setBarWidth}
            colors={room ? colors : undefined}
          />
        )}
      </Strip>
      {problem !== null && (
        <View style={[styles.problem, room && styles.problemOnRoom]}>
          <RefusalText message={problem} />
        </View>
      )}
    </View>
  );
}

/** The number of the page as a field in its place; leaving it saves. */
function PageField({
  before,
  value,
  after,
  digits,
  onChange,
  onLeave,
  onCancel,
  styles,
  room,
}: {
  before: string;
  value: string;
  after: string;
  /** How many digits the last page has, for which there is always room. */
  digits: number;
  onChange: (value: string) => void;
  onLeave: () => void;
  onCancel: () => void;
  /** The line's own, which are white on a room. */
  styles: ReturnType<typeof sheet>;
  room: string | undefined;
}) {
  const colors = room ? roomColors(room) : undefined;
  // Android paints a selection in the colour as it is, so on a room it is a
  // thin white; iOS thins it itself, and draws the caret in it too.
  const isAndroid = process.env.EXPO_OS === "android";
  const { t } = useTranslation(["reading", "common"]);
  const isBeside = useIsBeside();
  const field = useRef<TextInputInstance>(null);
  // `autoFocus` alone does not select the number on iOS, where only being asked
  // to take the focus heeds `selectTextOnFocus`. Typing would add to it.
  useLayoutEffect(() => field.current?.focus(), []);
  // Android's Back only hides the keyboard, and the field keeps the focus.
  useEffect(() => {
    if (process.env.EXPO_OS !== "android") return;
    const hidden = Keyboard.addListener("keyboardDidHide", onCancel);
    return () => hidden.remove();
  }, [onCancel]);

  return (
    <View style={styles.typing}>
      <Text style={styles.place}>{before.trim()}</Text>
      <View>
        <Text
          accessible={false}
          importantForAccessibility="no"
          style={[styles.place, styles.widest]}
        >
          {"0".repeat(Math.max(value.length, digits))}
        </Text>
        <TextInput
          ref={field}
          accessibilityLabel={t("progress.page")}
          value={value}
          onChangeText={(text) => onChange(digitsOnly(text))}
          onBlur={onLeave}
          keyboardType="number-pad"
          // On an iPhone this puts a bar with the button above the number pad,
          // which has no return key. Not with another page beside this one, which
          // React Native would scroll by the keyboard's height because of the bar;
          // a tap elsewhere saves there too.
          inputAccessoryViewButtonLabel={
            isBeside ? undefined : t("common:form.done")
          }
          maxLength={6}
          selectTextOnFocus
          autoFocus
          selectionColor={isAndroid ? colors?.border : colors?.ink}
          cursorColor={colors?.ink}
          selectionHandleColor={colors?.ink}
          style={styles.input}
        />
        <View style={styles.underline} />
      </View>
      <Text style={styles.place}>{after.trim()}</Text>
    </View>
  );
}

const lineHeight = 22;
const target = process.env.EXPO_OS === "android" ? 48 : 44;
/** How far touches count beyond the line, mostly above it: the bar is below. */
const reach = { top: target - lineHeight - 8, bottom: 8 };
const beside = 12;

const sheet = (colors: Colors) => {
  // All of one height, so that the line keeps its own whatever stands in it,
  // and centred. By their baselines, or with margins of their own, React Native
  // places them wrongly until the second layout, and what is below jumps.
  const text = { lineHeight, fontVariant: ["tabular-nums"] } as const;
  const place = {
    ...text,
    fontSize: 15,
    fontWeight: "600",
    color: colors.ink,
  } as const;
  return StyleSheet.create({
    strip: {
      marginTop: -reach.top,
      paddingTop: reach.top,
      marginBottom: -reach.bottom,
      paddingBottom: reach.bottom,
      marginHorizontal: -beside,
      paddingHorizontal: beside,
      gap: 8,
    },
    line: { flexDirection: "row", alignItems: "center", columnGap: 12 },
    words: {
      flex: 1,
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      columnGap: 12,
    },
    number: { flexShrink: 1 },
    pressed: { opacity: 0.5 },
    place,
    percent: {
      ...text,
      marginLeft: "auto",
      fontSize: 14,
      color: colors.inkMuted,
    },
    pencil: { marginVertical: (lineHeight - 44) / 2 },
    undo: {
      flexShrink: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    undoText: {
      ...text,
      flexShrink: 1,
      fontSize: 14.5,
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
    widest: { opacity: 0 },
    underline: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: -2,
      height: 2,
      backgroundColor: colors.accent,
    },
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
    // Clear of the grip, which reaches 12 points below the bar's place.
    problem: { marginTop: 16 },
    // The reason is written for a light ground.
    problemOnRoom: {
      padding: 8,
      borderRadius: 10,
      backgroundColor: lightColors.surface,
    },
  });
};

const themedStyles = themed(sheet);
