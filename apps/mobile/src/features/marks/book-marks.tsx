import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { BookDetail } from "../../data/library.ts";
import type { Mark } from "../../data/marks.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { Rows, Section } from "../books/section.tsx";
import { SecondaryButton } from "../shell/form-controls.tsx";
import { useSyncState } from "../sync/refresh.ts";
import { MarkSummary } from "./mark-summary.tsx";
import { useMarkText } from "./mark-text.ts";
import { useShared } from "./shared-people.ts";
import { useMarkJump } from "./use-mark-jump.ts";
import { useMarks } from "./use-marks.ts";

const shown = 3;

/** The newest marks on a book's page; of what others shared only how much. */
export function BookMarks({ book }: { book: BookDetail }) {
  const { t } = useTranslation("marks");
  const { number } = useFormat();
  const styles = useThemed(themedStyles);
  const highlightsOffered = useSyncState().highlights;
  const marks = useMarks(book.id);
  const { sharers } = useShared(book.id);
  const jump = useMarkJump(book.id, book.files);
  if (marks.length === 0 && sharers.length === 0) return null;

  const show = () =>
    router.push({ pathname: "/book-marks", params: { bookId: book.id } });

  return (
    <Section title={highlightsOffered ? t("listTitle") : t("yours")}>
      <Rows>
        {marks
          .slice(-shown)
          .reverse()
          .map((mark) => (
            <Newest
              key={mark.id}
              mark={mark}
              pageCount={book.pageCount}
              onJump={jump(mark)}
            />
          ))}
        {sharers.map(({ id, name, count }) => (
          <Pressable
            key={id}
            accessibilityRole="button"
            onPress={show}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <Text style={styles.sharer}>
              {t("sharedCount", { name, count, formatted: number(count) })}
            </Text>
          </Pressable>
        ))}
        <View style={styles.all}>
          <SecondaryButton
            label={
              marks.length > 0
                ? t("allCount", { formatted: number(marks.length) })
                : t("show")
            }
            onPress={show}
          />
        </View>
      </Rows>
    </Section>
  );
}

function Newest({
  mark,
  pageCount,
  onJump,
}: {
  mark: Mark;
  pageCount: number | null;
  onJump: (() => void) | undefined;
}) {
  const styles = useThemed(themedStyles);
  const { main, quotes, chapter, colour, page } = useMarkText(mark, pageCount);
  const { t } = useTranslation("marks");
  const { number } = useFormat();
  return (
    <Pressable
      accessibilityRole={onJump ? "button" : undefined}
      onPress={onJump}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <MarkSummary
        colour={colour}
        ribbon={mark.format !== "audio"}
        main={main}
        quotes={quotes}
        note={mark.note}
        meta={
          chapter ?? (page === null ? "" : t("page", { page: number(page) }))
        }
      />
    </Pressable>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    row: {
      minHeight: 44,
      justifyContent: "center",
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    pressed: { opacity: 0.5 },
    sharer: { fontSize: 15, lineHeight: 20, color: colors.inkMuted },
    all: { padding: 14 },
  }),
);
