import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View } from "react-native";
import { getMark, type Mark, type SharedHighlight } from "../../data/marks.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useCard } from "../shell/card.ts";
import { MoreButton } from "../shell/more-button.tsx";
import { MarkSummary } from "./mark-summary.tsx";
import { useMarkText } from "./mark-text.ts";
import { NoteField } from "./note-field.tsx";
import { useMarkActions } from "./use-mark-actions.ts";

/** One's own highlight or bookmark, whose note is written here. */
export function OwnMarkCard({
  mark,
  pageCount,
  writing,
  onWrite,
  onWritten,
  onRemoved,
  onJump,
}: {
  mark: Mark;
  pageCount: number | null;
  writing: boolean;
  onWrite: (mark: Mark) => void;
  /** The field was left. */
  onWritten: () => void;
  onRemoved: (mark: Mark) => void;
  onJump: (() => void) | undefined;
}) {
  const styles = useThemed(themedStyles);
  const card = useCard();
  const { t } = useTranslation(["marks", "reader"]);
  const { main, quotes, chapter, colour, page } = useMarkText(mark, pageCount);
  const { number } = useFormat();
  // Removed elsewhere while its note is open: nothing is left to do with it.
  const isGone = useLocalData((db) => getMark(db, mark.id) === undefined);
  const jump = isGone ? undefined : onJump;
  const keepNote = useRef<() => void>(null);
  const meta = [
    chapter ?? (page !== null && t("page", { page: number(page) })),
    mark.shared && t("sharedWithHousehold"),
  ]
    .filter(Boolean)
    .join(" · ");
  const { menu, accessibility } = useMarkActions(mark, {
    title: main.length > 80 ? `${main.slice(0, 80).trimEnd()}…` : main,
    onNote: () => onWrite(mark),
    onRemoved,
    keepNote: () => keepNote.current?.(),
  });
  return (
    <View style={[card, styles.card]}>
      <View style={styles.top}>
        <Pressable
          {...(!isGone && accessibility)}
          accessibilityRole={jump ? "button" : undefined}
          accessibilityLabel={[
            [colour ? t("highlight") : t("bookmarks"), colour && t(colour)]
              .filter(Boolean)
              .join(", "),
            chapter,
            main,
            mark.shared && t("sharedWithHousehold"),
          ]
            .filter(Boolean)
            .join(". ")}
          onPress={jump}
          onLongPress={isGone ? undefined : menu}
          style={({ pressed }) => [styles.open, pressed && styles.pressed]}
        >
          <MarkSummary
            colour={colour}
            ribbon={mark.format !== "audio"}
            main={main}
            quotes={quotes}
            meta={meta}
          />
        </Pressable>
        {!isGone && <MoreButton label={t("reader:more")} onPress={menu} />}
      </View>
      <NoteField
        mark={mark}
        open={writing}
        onOpen={() => onWrite(mark)}
        onClose={onWritten}
        keepRef={keepNote}
      />
    </View>
  );
}

/** What somebody else shared. */
export function SharedMarkCard({ entry }: { entry: SharedHighlight }) {
  const styles = useThemed(themedStyles);
  const card = useCard();
  const { t } = useTranslation("marks");
  const passage = entry.passage.replace(/\s+/g, " ");
  const by = t("byName", { name: entry.userName });
  return (
    <View
      accessible
      accessibilityLabel={[
        `${t("highlight")}, ${t(entry.colour)}, ${by}`,
        entry.chapter,
        passage,
        entry.note,
      ]
        .filter(Boolean)
        .join(". ")}
      style={[card, styles.card]}
    >
      <MarkSummary
        colour={entry.colour}
        ribbon={false}
        main={passage}
        quotes
        note={entry.note}
        full
        meta={[entry.userName, entry.chapter].filter(Boolean).join(" · ")}
      />
    </View>
  );
}

const themedStyles = themed(() =>
  StyleSheet.create({
    card: { padding: 14, gap: 8 },
    top: { flexDirection: "row", alignItems: "flex-start", gap: 4 },
    open: { flex: 1, minHeight: 44, justifyContent: "center" },
    pressed: { opacity: 0.5 },
  }),
);
