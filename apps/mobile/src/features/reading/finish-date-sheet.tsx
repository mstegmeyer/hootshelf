import { toIsoDate } from "@hootshelf/core";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Switch, Text, View } from "react-native";
import { finishBook, type RefusalCode } from "../../data/queue.ts";
import { getMyReading } from "../../data/reading.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useSession } from "../session/session.ts";
import { PrimaryButton } from "../shell/form-controls.tsx";
import { DateField, RefusalText, SheetContent } from "../shell/sheet.tsx";
import { saveChange } from "../sync/save-change.ts";
import { askFormat } from "./ask-format.ts";
import { dropClearing } from "./clear-status.ts";
import { useReadingRefusal } from "./refusal.ts";

/** Changes the finish date of a finished book, or forgets it, as the web's date dialog; it also finishes a book being read. */
export function FinishDateSheet() {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { bookId } = useLocalSearchParams<{ bookId: string }>();
  const { t } = useTranslation(["reading", "common"]);
  const refusalMessage = useReadingRefusal();
  const userId = useSession().user?.id ?? "";
  const current = useLocalData((db) =>
    getMyReading(db, userId, bookId),
  )?.current;
  const endedOn = current?.endedOn ?? null;
  const [date, setDate] = useState(() => endedOn ?? toIsoDate(new Date()));
  const [unknown, setUnknown] = useState(
    current?.status === "read" && endedOn === null,
  );
  const [refusal, setRefusal] = useState<RefusalCode | null>(null);

  const save = () => {
    dropClearing(bookId);
    let readingId = "";
    const refused = saveChange((db, actor) => {
      readingId = finishBook(db, actor, {
        bookId,
        date: unknown ? null : date,
      });
    });
    if (refused) return setRefusal(refused);
    // A book that was read already only had its date changed.
    const asked =
      current?.status !== "read" &&
      askFormat({ bookId, readingId, from: "sheet" });
    if (!asked) router.back();
  };

  return (
    <SheetContent
      title={t("finishDate.title")}
      footer={
        <>
          <RefusalText message={refusal && refusalMessage(refusal)} />
          <PrimaryButton label={t("common:form.save")} onPress={save} />
        </>
      }
    >
      <DateField
        label={t("finishDate.date")}
        value={date}
        onChange={setDate}
        maximumDate={toIsoDate(new Date())}
        disabled={unknown}
      />
      <View style={styles.unknown}>
        <Text style={styles.unknownLabel}>{t("finishDate.unknown")}</Text>
        <Switch
          accessibilityLabel={t("finishDate.unknown")}
          value={unknown}
          onValueChange={setUnknown}
          trackColor={{ true: colors.accent }}
        />
      </View>
    </SheetContent>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    unknown: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      minHeight: 44,
    },
    unknownLabel: {
      flexShrink: 1,
      fontSize: 15,
      lineHeight: 20,
      color: colors.ink,
    },
  }),
);
