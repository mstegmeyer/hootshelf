import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { callServer, errorCode, useErrorMessage } from "../server/call.ts";
import { DateChip } from "../shell/date-chip.tsx";
import { RefusalText } from "../shell/sheet.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { useReadingRefusal } from "../reading/refusal.ts";
import { refresh, useServerReachable } from "../sync/refresh.ts";

/**
 * "Started 3 November" of the current read-through. Changing it needs the
 * server; without one it is plain text.
 */
export function StartDay({
  bookId,
  startedOn,
  max,
  disabled = false,
}: {
  bookId: string;
  startedOn: string | null;
  max: string;
  disabled?: boolean;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("reading");
  const format = useFormat();
  const reachable = useServerReachable();
  const errorMessage = useErrorMessage();
  const refusalMessage = useReadingRefusal();
  const [problem, setProblem] = useState<string | null>(null);
  const label = startedOn
    ? t("book.started", { date: format.day(startedOn) })
    : t("book.startedUndated");
  // An answer may come after the page is gone: a message takes it then.
  const isOpen = useRef(true);
  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);

  const save = async (date: string | null) => {
    if (date === startedOn) return;
    setProblem(null);
    try {
      // The server checks the date against what it has: waiting changes go first.
      await refresh();
      await callServer((api) =>
        api.reading.books[":bookId"]["start-date"].$put({
          param: { bookId },
          json: { date },
        }),
      );
      // The phone checks the finish date against its copy.
      await refresh();
    } catch (error) {
      const message =
        errorCode(error as Error) === "ends_before_start"
          ? refusalMessage("ends_before_start")
          : errorMessage(error as Error);
      if (isOpen.current) setProblem(message);
      else showSnackbar({ message, tone: "error" });
    }
  };

  return (
    <View style={styles.box}>
      {reachable && !disabled ? (
        <DateChip
          value={startedOn}
          label={label}
          max={max}
          unknown
          save={save}
        />
      ) : (
        <Text style={styles.text}>{label}</Text>
      )}
      <RefusalText message={problem} />
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    box: { alignItems: "center", gap: 4 },
    text: { fontSize: 15, lineHeight: 20, color: colors.inkMuted },
  }),
);
