import { router, Stack, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import type { Mark } from "../../data/marks.ts";
import { fonts } from "../../theme.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { TextButton } from "../shell/form-controls.tsx";
import { readableColumn } from "../shell/layout.ts";
import { Toolbar } from "../shell/toolbar";
import { useServerReachable } from "../sync/refresh.ts";
import { useNotice } from "./notice.ts";
import { RemovedLine } from "./removed-line.tsx";
import { useSharers } from "./shared-people.ts";
import { useTints } from "./swatches.tsx";
import { draftOf, saveMark } from "./use-marks.ts";

/** One person's shared highlights in a book; one's own can be taken back. */
export function SharedHighlightsSheet() {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const tints = useTints();
  const { t } = useTranslation("marks");
  const { bookId, userId } = useLocalSearchParams<{
    bookId: string;
    userId: string;
  }>();
  const person = useSharers(bookId).find((sharer) => sharer.id === userId);
  const reachable = useServerReachable();
  const { notice, show } = useNotice();
  const own = person?.entries.some((entry) => entry.mark) ?? false;
  const stopped = reachable ? t("sharingStopped") : t("sharingStoppedOffline");

  const stopSharing = (mark: Mark) => {
    saveMark({ ...draftOf(mark), shared: false });
    show(stopped, {
      label: t("undo"),
      onPress: () => saveMark({ ...draftOf(mark), shared: true }),
    });
  };

  return (
    <ScrollView
      style={styles.sheet}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
    >
      <Stack.Screen
        options={{
          title:
            person && !own
              ? t("highlightsOf", { name: person.name })
              : t("yourShared"),
        }}
      />
      <Toolbar placement="left">
        <Toolbar.Button onPress={() => router.back()}>
          {t("done")}
        </Toolbar.Button>
      </Toolbar>
      {person?.entries.map(({ id, colour, chapter, passage, note, mark }) => (
        <View key={id} style={styles.entry}>
          {chapter && <Text style={styles.chapter}>{chapter}</Text>}
          <Text style={styles.passage}>
            <Text style={{ backgroundColor: tints[colour] }}>
              {passage.replace(/\s+/g, " ")}
            </Text>
          </Text>
          {note && <Text style={styles.note}>{note}</Text>}
          {mark && (
            <TextButton
              label={t("stopSharing")}
              onPress={() => stopSharing(mark)}
            />
          )}
        </View>
      ))}
      {notice && (
        <RemovedLine
          notice={notice}
          message={stopped}
          ink={colors.ink}
          accent={colors.accent}
        />
      )}
    </ScrollView>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    sheet: { flex: 1 },
    content: { ...readableColumn, paddingBottom: 32 },
    entry: {
      gap: 4,
      paddingHorizontal: 20,
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    chapter: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
    passage: {
      fontFamily: fonts.passage,
      fontSize: 16,
      lineHeight: 23,
      color: colors.ink,
    },
    note: { fontSize: 15, lineHeight: 20, color: colors.ink },
  }),
);
