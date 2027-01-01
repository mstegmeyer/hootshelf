import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import type { OpenCheck } from "../../data/shelf-check.ts";
import type { ShelfLine } from "../../data/shelf-check-list.ts";
import { corners } from "../../theme.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { BookCover } from "../books/book-cover.tsx";
import { StatusLine } from "../books/status-line.tsx";
import { useCardColor } from "../shell/card.ts";
import { RowButton, TextButton } from "../shell/form-controls.tsx";
import { largeTextScale } from "../shell/layout.ts";
import { PlatformSymbol } from "../shell/symbol.tsx";
import { WaitingMark } from "../sync/waiting-mark.tsx";
import { BlankCover } from "./blank-cover.tsx";
import { ClearPlaceButton } from "./clear-place-button.tsx";
import { RowPlace, usePlaceName } from "./row-place.tsx";

const coverWidth = 36;

/** A book of the list with what is known of it and what puts it right. */
export function CheckedBookRow({
  check,
  line: { group, row, isHere, first, last },
  waiting,
  onToggle,
  clearPlace,
  putBack,
  onMoveHere,
  onAdd,
  onUndo,
}: {
  check: OpenCheck;
  line: Extract<ShelfLine, { type: "row" }>;
  /** A move of it has not reached the server yet. */
  waiting: boolean;
  onToggle: () => void;
  /** For its copy, "Not here" and the way back. */
  clearPlace: () => void;
  putBack: () => void;
  onMoveHere: (title: string) => void;
  onAdd: (title: string) => void;
  /** Absent where "Undo all" takes the row's move back. */
  onUndo?: () => void;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["shelf-check", "books", "scan"]);
  const placeName = usePlaceName(check);
  const large = useWindowDimensions().fontScale > largeTextScale;
  const { book, copy, isbn13 } = row;
  const title = book?.title ?? t("scan:offline.isbn", { isbn: isbn13 });
  const settled = row.settled && !isHere;
  const inPlace = group === "missing" || group === "here";
  const canTick = inPlace && !settled;
  /** "Not here" still says how it went, or offers its "Undo". */
  const [isClearing, setIsClearing] = useState(false);
  const canClear = canTick && !isHere && copy !== null;
  // Its button is too wide to stand beside the title. A book that was ticked
  // keeps the room, so that the rows below stay under the thumb.
  const hasButtonBelow =
    !large &&
    copy !== null &&
    (group === "missing" || (group === "here" && !isHere));
  // Higher once the reason for a failure stands below it.
  const [buttonHeight, setButtonHeight] = useState(44);

  const settledText =
    group === "unknown"
      ? t("onToAdd")
      : copy?.locationId
        ? t("moved", { place: placeName(copy.locationId) })
        : t("books:copies.noLocation");
  // Where it stands says the heading over it already.
  const showPlace = !inPlace || copy === null || copy.lent;

  const content = (
    <>
      <View style={styles.leading}>
        {canTick && (
          <View style={[styles.circle, isHere && styles.circleOn]}>
            {isHere && (
              <PlatformSymbol
                name="checkmark"
                size={14}
                color={colors.onAccent}
                contain
              />
            )}
          </View>
        )}
        {inPlace && !canTick && <View style={styles.noCircle} />}
        {book ? (
          <BookCover {...book} size="spine" width={coverWidth} />
        ) : (
          <BlankCover width={coverWidth} />
        )}
      </View>
      <View
        style={[
          styles.text,
          large && styles.textLarge,
          hasButtonBelow && { paddingBottom: buttonHeight + 4 },
        ]}
      >
        <Text
          style={styles.title}
          numberOfLines={book ? undefined : 1}
          adjustsFontSizeToFit={!book}
        >
          {title}
        </Text>
        {settled ? (
          <StatusLine icon="finished" color={colors.accent} style={styles.done}>
            {settledText}
          </StatusLine>
        ) : (
          showPlace && (
            <RowPlace check={check} row={row} style={styles.detail} />
          )
        )}
        {waiting && <WaitingMark />}
      </View>
    </>
  );
  const button =
    canClear || isClearing ? (
      <ClearPlaceButton
        title={title}
        clear={clearPlace}
        undo={putBack}
        onCleared={() => setIsClearing(true)}
        onOver={() => setIsClearing(false)}
      />
    ) : settled ? (
      onUndo && (
        <TextButton
          label={t("undo")}
          accessibilityLabel={`${t("undo")}, ${title}`}
          onPress={onUndo}
        />
      )
    ) : group === "elsewhere" ? (
      <RowButton
        label={t("moveHere")}
        accessibilityLabel={t("moveHereNamed", { title })}
        onPress={() => onMoveHere(title)}
      />
    ) : (
      group === "unknown" && (
        <RowButton
          label={t("books:add.submit")}
          accessibilityLabel={`${t("books:add.submit")}, ${title}`}
          onPress={() => onAdd(title)}
        />
      )
    );
  const mainStyle = [styles.main, large && styles.mainLarge];

  return (
    <View
      style={[
        styles.row,
        { backgroundColor: useCardColor() },
        large && styles.rowLarge,
        first ? styles.first : styles.line,
        last && styles.last,
      ]}
    >
      {canTick ? (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={t("tick", { title })}
          accessibilityState={{ checked: isHere }}
          onPress={onToggle}
          style={mainStyle}
        >
          {content}
        </Pressable>
      ) : (
        <View style={mainStyle}>{content}</View>
      )}
      {button && (
        <View
          pointerEvents="box-none"
          style={hasButtonBelow && styles.buttonBelow}
          onLayout={({ nativeEvent }) =>
            setButtonHeight(nativeEvent.layout.height)
          }
        >
          {button}
        </View>
      )}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    row: {
      minHeight: 64,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 14,
    },
    rowLarge: {
      flexDirection: "column",
      alignItems: "stretch",
      gap: 0,
      paddingBottom: 8,
    },
    first: {
      borderTopLeftRadius: corners.card,
      borderTopRightRadius: corners.card,
    },
    line: { borderTopWidth: 1, borderTopColor: colors.border },
    last: {
      borderBottomLeftRadius: corners.card,
      borderBottomRightRadius: corners.card,
      marginBottom: 12,
    },
    main: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 8,
    },
    mainLarge: { flex: 0, flexDirection: "column", alignItems: "stretch" },
    leading: { flexDirection: "row", alignItems: "center", gap: 12 },
    circle: {
      width: 26,
      height: 26,
      borderRadius: 13,
      borderWidth: 2,
      borderColor: colors.control,
      alignItems: "center",
      justifyContent: "center",
    },
    circleOn: { borderColor: colors.accent, backgroundColor: colors.accent },
    // Keeps the cover where it was before the book was moved.
    noCircle: { width: 26 },
    text: { flex: 1, gap: 2 },
    // Under the title, past the circle and the cover.
    buttonBelow: {
      position: "absolute",
      left: 100,
      right: 14,
      bottom: 8,
      alignItems: "flex-start",
    },
    // In a column, `flex` would share out the height instead of the width.
    textLarge: { flex: 0 },
    title: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
    detail: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
    done: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: "600",
      color: colors.accent,
    },
  }),
);
