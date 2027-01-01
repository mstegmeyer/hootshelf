import { sortMarks } from "@hootshelf/core";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Mark } from "../../data/marks.ts";
import { useFormat } from "../../format.ts";
import { fonts } from "../../theme.ts";
import { MoreButton } from "../shell/more-button.tsx";
import { MarkSign } from "./mark-sign.tsx";
import { useMarkText } from "./mark-text.ts";
import { useMarkActions } from "./use-mark-actions.ts";
import { editNote, openHighlight } from "./use-marks.ts";

type Colors = { ink: string; muted: string; line: string };

type Props = {
  marks: readonly Mark[];
  /** The book's length in pages, for an EPUB's page numbers. */
  pageCount: number | null;
  colors: Colors;
  /** What tapping a row does; undefined for a place that cannot be shown. */
  onJump: (mark: Mark) => (() => void) | undefined;
  /** Before the sheet goes on to the note. */
  onRemoved: (mark: Mark) => void;
};

function Row({
  mark,
  pageCount,
  colors,
  onJump,
  onRemoved,
}: Omit<Props, "marks"> & { mark: Mark }) {
  const { t } = useTranslation(["marks", "reader"]);
  const { number } = useFormat();
  const { main, page, quotes, chapter, colour } = useMarkText(mark, pageCount);
  const jump = mark.found ? onJump(mark) : undefined;
  const meta = [
    colour && t(colour),
    chapter,
    mark.shared && t("sharedWithHousehold"),
  ]
    .filter(Boolean)
    .join(" · ");
  // The rows of one page would share its number as their title.
  const passage = main.length > 80 ? `${main.slice(0, 80).trimEnd()}…` : main;
  const { menu, accessibility } = useMarkActions(mark, {
    title:
      colour || page === null ? passage : t("page", { page: number(page) }),
    onNote: () =>
      router.push(colour ? openHighlight(mark.id, true) : editNote(mark.id)),
    onRemoved,
  });

  return (
    <View style={[styles.line, { borderBottomColor: colors.line }]}>
      <Pressable
        {...accessibility}
        accessibilityRole={jump ? "button" : undefined}
        onPress={jump}
        onLongPress={menu}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      >
        <MarkSign
          colour={colour}
          ribbon={mark.format !== "audio"}
          color={colors.muted}
        />
        <View style={styles.text}>
          <Text
            numberOfLines={2}
            style={[
              styles.main,
              { color: colors.ink },
              quotes && styles.passage,
            ]}
          >
            {main}
          </Text>
          {mark.note && (
            <Text
              numberOfLines={3}
              style={[styles.note, { color: colors.ink }]}
            >
              {mark.note}
            </Text>
          )}
          {meta ? (
            <Text
              numberOfLines={2}
              style={[styles.small, { color: colors.muted }]}
            >
              {meta}
            </Text>
          ) : null}
        </View>
        {page !== null && (
          <Text style={[styles.small, { color: colors.muted }]}>
            {number(page)}
          </Text>
        )}
      </Pressable>
      <MoreButton label={t("reader:more")} onPress={menu} />
    </View>
  );
}

/** Bookmarks in book order, those of an earlier file at the end. */
export function MarkList({ marks, ...row }: Props) {
  const { t } = useTranslation("marks");
  const { found, earlier } = sortMarks(marks);
  const rows = (list: Mark[]) =>
    list.map((mark) => <Row key={mark.id} {...row} mark={mark} />);
  return (
    <View>
      {rows(found)}
      {earlier.length > 0 && (
        <>
          <View style={styles.earlier}>
            <Text
              accessibilityRole="header"
              style={[styles.note, { color: row.colors.ink }]}
            >
              {t("earlier")}
            </Text>
            <Text style={[styles.small, { color: row.colors.muted }]}>
              {t("earlierText")}
            </Text>
          </View>
          {rows(earlier)}
        </>
      )}
    </View>
  );
}

/** A centred line or two where there is nothing to list. */
export function NoMarks({ text, colors }: { text: string; colors: Colors }) {
  const { t } = useTranslation("marks");
  return (
    <View style={styles.empty}>
      <Text style={[styles.note, { color: colors.ink }]}>{t("empty")}</Text>
      <Text style={[styles.small, styles.centred, { color: colors.muted }]}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  line: {
    flexDirection: "row",
    alignItems: "center",
    paddingRight: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  row: {
    flex: 1,
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingLeft: 20,
    paddingVertical: 10,
  },
  passage: { fontFamily: fonts.passage },
  pressed: { opacity: 0.5 },
  text: { flex: 1, gap: 2 },
  main: { fontSize: 16, lineHeight: 21 },
  note: { fontSize: 15, lineHeight: 20, fontWeight: "600" },
  small: { fontSize: 13, lineHeight: 18, fontVariant: ["tabular-nums"] },
  earlier: { paddingHorizontal: 20, paddingTop: 20, gap: 2 },
  empty: { alignItems: "center", gap: 4, padding: 32 },
  centred: { textAlign: "center" },
});
