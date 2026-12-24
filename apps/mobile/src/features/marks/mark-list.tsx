import { clock, excerpt, markPlace, pageAt, sortMarks } from "@hootshelf/core";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Mark } from "../../data/marks.ts";
import { useFormat } from "../../format.ts";
import { showActionMenu } from "../shell/action-menu";
import { deleteMark, editNote } from "./use-marks.ts";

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
  const { t } = useTranslation(["marks", "common"]);
  const { number } = useFormat();
  const place = markPlace(mark);
  const jump = mark.found ? onJump(mark) : undefined;
  const at = place?.format === "epub" && place.locations.totalProgression;
  const page =
    typeof at === "number" && pageCount ? pageAt(at, pageCount) : null;
  const main =
    place?.format === "audio"
      ? clock(place.time)
      : place?.format === "pdf"
        ? t("page", { page: number(place.index + 1) })
        : excerpt(place?.text.highlight ?? "") ||
          (page === null ? t("bookmarks") : t("page", { page: number(page) }));
  const chapter = place && place.format !== "pdf" ? place.title : undefined;
  const noteLabel = mark.note ? t("editNote") : t("addNote");

  const edit = () => router.push(editNote(mark.id));
  const remove = () => {
    deleteMark(mark.id);
    onRemoved(mark);
  };

  return (
    <Pressable
      accessibilityRole={jump ? "button" : undefined}
      accessibilityActions={[
        { name: "note", label: noteLabel },
        { name: "remove", label: t("remove") },
      ]}
      onAccessibilityAction={({ nativeEvent }) => {
        if (nativeEvent.actionName === "note") edit();
        if (nativeEvent.actionName === "remove") remove();
      }}
      onPress={jump}
      onLongPress={() =>
        showActionMenu({
          title: page === null ? main : t("page", { page: number(page) }),
          cancel: t("common:form.cancel"),
          actions: [
            { label: noteLabel, onPress: edit },
            { label: t("remove"), destructive: true, onPress: remove },
          ],
        })
      }
      style={({ pressed }) => [
        styles.row,
        { borderBottomColor: colors.line },
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.text}>
        <Text numberOfLines={2} style={[styles.main, { color: colors.ink }]}>
          {main}
        </Text>
        {mark.note && (
          <Text numberOfLines={3} style={[styles.note, { color: colors.ink }]}>
            {mark.note}
          </Text>
        )}
        {chapter ? (
          <Text
            numberOfLines={1}
            style={[styles.small, { color: colors.muted }]}
          >
            {chapter}
          </Text>
        ) : null}
      </View>
      {page !== null && (
        <Text style={[styles.small, { color: colors.muted }]}>
          {number(page)}
        </Text>
      )}
    </Pressable>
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
  row: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pressed: { opacity: 0.5 },
  text: { flex: 1, gap: 2 },
  main: { fontSize: 16, lineHeight: 21 },
  note: { fontSize: 15, lineHeight: 20, fontWeight: "600" },
  small: { fontSize: 13, lineHeight: 18, fontVariant: ["tabular-nums"] },
  earlier: { paddingHorizontal: 20, paddingTop: 20, gap: 2 },
  empty: { alignItems: "center", gap: 4, padding: 32 },
  centred: { textAlign: "center" },
});
