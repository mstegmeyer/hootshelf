import {
  clock,
  excerpt,
  highlightColours,
  markPlace,
  pageAt,
  sortMarks,
} from "@hootshelf/core";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Mark } from "../../data/marks.ts";
import { useFormat } from "../../format.ts";
import { fonts } from "../../theme.ts";
import { showActionMenu } from "../shell/action-menu";
import { MoreButton } from "../shell/more-button.tsx";
import { PlatformSymbol } from "../shell/symbol.tsx";
import { useTints } from "./swatches.tsx";
import {
  deleteMark,
  draftOf,
  editNote,
  openHighlight,
  saveMark,
} from "./use-marks.ts";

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
  const { t } = useTranslation(["marks", "common", "reader"]);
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
  const tints = useTints();
  const colour = mark.kind === "highlight" ? mark.colour : null;
  const meta = [
    colour && t(colour),
    chapter,
    mark.shared && t("sharedWithHousehold"),
  ]
    .filter(Boolean)
    .join(" · ");
  const removeLabel = colour ? t("removeHighlight") : t("remove");

  const edit = () =>
    router.push(colour ? openHighlight(mark.id, true) : editNote(mark.id));
  const remove = () => {
    deleteMark(mark.id);
    onRemoved(mark);
  };
  const share = () => saveMark({ ...draftOf(mark), shared: !mark.shared });
  const actions = [
    ...(colour
      ? highlightColours
          .filter((other) => other !== colour)
          .map((other) => ({
            label: t(other),
            onPress: () => saveMark({ ...draftOf(mark), colour: other }),
          }))
      : []),
    { label: noteLabel, onPress: edit },
    ...(colour
      ? [
          {
            label: mark.shared ? t("stopSharing") : t("share"),
            onPress: share,
          },
        ]
      : []),
    { label: removeLabel, destructive: true, onPress: remove },
  ];
  // The rows of one page would share its number as their title.
  const passage = main.length > 80 ? `${main.slice(0, 80).trimEnd()}…` : main;
  const menu = () =>
    showActionMenu({
      title:
        colour || page === null ? passage : t("page", { page: number(page) }),
      cancel: t("common:form.cancel"),
      actions,
    });

  return (
    <View style={[styles.line, { borderBottomColor: colors.line }]}>
      <Pressable
        accessibilityRole={jump ? "button" : undefined}
        accessibilityActions={actions.map(({ label }) => ({
          name: label,
          label,
        }))}
        onAccessibilityAction={({ nativeEvent }) =>
          actions
            .find(({ label }) => label === nativeEvent.actionName)
            ?.onPress()
        }
        onPress={jump}
        onLongPress={menu}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      >
        <View style={styles.sign}>
          {colour ? (
            <View
              accessible
              accessibilityLabel={t("highlight")}
              style={[
                styles.swatch,
                {
                  backgroundColor: tints[colour],
                  borderColor: colors.muted,
                },
              ]}
            />
          ) : (
            mark.format !== "audio" && (
              <View accessible accessibilityLabel={t("bookmarks")}>
                <PlatformSymbol
                  name="bookmark.fill"
                  size={16}
                  color={colors.muted}
                />
              </View>
            )
          )}
        </View>
        <View style={styles.text}>
          <Text
            numberOfLines={2}
            style={[
              styles.main,
              { color: colors.ink },
              place?.format === "epub" && styles.passage,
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
  sign: { width: 16, alignItems: "center", alignSelf: "flex-start" },
  swatch: { width: 14, height: 18, borderRadius: 3, borderWidth: 1 },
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
