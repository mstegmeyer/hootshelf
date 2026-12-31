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
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { Ring } from "../shell/ring.tsx";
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
}: {
  book: MovableBook;
  page: number | null;
  time: number | null;
  /** There is nothing but the audiobook, and so no page to be on. */
  timeOnly: boolean;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["reading", "common"]);
  const { fontScale } = useWindowDimensions();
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
  } = usePageMoves({ book, page, time, timeOnly });

  const words = placeText(shown);
  const [before = "", after = ""] = placeText(gap).split(gap);
  const number = inTime ? clock(shown) : String(shown);
  const isRoomy = barWidth >= roomyWidth * fontScale;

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
                style={({ pressed }) => [
                  styles.undo,
                  pressed && styles.pressed,
                ]}
              >
                <View style={styles.ring}>
                  <Ring phase="undo" color={colors.accent} />
                </View>
                <Text style={styles.undoText}>{t("common:action.undo")}</Text>
              </Pressable>
            ) : (
              percent !== null && (
                <Text style={styles.percent}>{t("percent", { percent })}</Text>
              )
            )}
          </View>
          <View style={styles.pencil}>
            <EditButton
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
          />
        )}
      </Strip>
      {problem !== null && (
        <View style={styles.problem}>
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
}: {
  before: string;
  value: string;
  after: string;
  /** How many digits the last page has, for which there is always room. */
  digits: number;
  onChange: (value: string) => void;
  onLeave: () => void;
  onCancel: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["reading", "common"]);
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
      <View style={styles.field}>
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
          // which has no return key.
          inputAccessoryViewButtonLabel={t("common:form.done")}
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
    line: { flexDirection: "row", alignItems: "center", columnGap: 12 },
    // By the baseline: centred in a row that wraps, a child is placed as if it
    // had no margins, which those of `reach` would push off the line.
    words: {
      flex: 1,
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "baseline",
      columnGap: 12,
    },
    number: { ...reach, flexShrink: 1 },
    pressed: { opacity: 0.5 },
    place,
    percent: {
      marginLeft: "auto",
      fontSize: 14,
      lineHeight: 20,
      color: colors.inkMuted,
      fontVariant: ["tabular-nums"],
    },
    pencil: { marginVertical: (lineHeight - 44) / 2 },
    undo: {
      ...reach,
      // Its smaller letters sit lower in their line, which would grow by it.
      marginBottom: -below - 1,
      flexShrink: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    // Its lower edge counts as a baseline, and would make the line taller.
    ring: { marginVertical: -2 },
    undoText: {
      // Its baseline is the button's then, not the ring's lower edge.
      alignSelf: "baseline",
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
      alignItems: "baseline",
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
    // Clear of the grip, which reaches 12 points below the bar's place.
    problem: { marginTop: 16 },
  });
});
