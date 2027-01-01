import { actionTimes } from "@hootshelf/core";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { latestSender } from "../../data/latest-sender.ts";
import { useFormat } from "../../format.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useReadingRefusal } from "../reading/refusal.ts";
import { callServer, errorCode, useErrorMessage } from "../server/call.ts";
import { announce } from "../shell/announce.tsx";
import { DateChip } from "../shell/date-chip.tsx";
import { RefusalText } from "../shell/sheet.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { refresh, useServerReachable } from "../sync/refresh.ts";
import { SavedLine } from "./choices.tsx";

/** The start day of the current read-through, and how its changes are sent. */
export function useStartDay(bookId: string, startedOn: string | null) {
  const { t } = useTranslation("finish");
  const errorMessage = useErrorMessage();
  const refusalMessage = useReadingRefusal();
  const [problem, setProblem] = useState<string | null>(null);
  // The day chosen last, which stands until the server has answered.
  const [chosen, setChosen] = useState<{ day: string | null } | null>(null);
  const [saved, setSaved] = useState(false);
  const savedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // An answer may come after the page is gone: a message takes it then.
  const isOpen = useRef(true);
  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
      clearTimeout(savedTimer.current);
    };
  }, []);
  const day = chosen ? chosen.day : startedOn;

  const settled = (error: unknown) => {
    const message =
      error === null
        ? null
        : errorCode(error as Error) === "ends_before_start"
          ? refusalMessage("ends_before_start")
          : errorMessage(error as Error);
    if (!isOpen.current) {
      if (message) showSnackbar({ message, tone: "error" });
      return;
    }
    setChosen(null);
    setProblem(message);
    if (message) return;
    setSaved(true);
    announce(t("saved"));
    clearTimeout(savedTimer.current);
    savedTimer.current = setTimeout(() => setSaved(false), actionTimes.done);
  };
  const latestSettled = useRef(settled);
  latestSettled.current = settled;
  const [send] = useState(() =>
    latestSender<string | null>(
      async (date) => {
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
      },
      (error) => latestSettled.current(error),
    ),
  );

  const save = (date: string | null) => {
    if (date !== day) {
      setChosen({ day: date });
      setProblem(null);
      setSaved(false);
      send(date);
    }
    return null;
  };

  return { day, save, saved, problem };
}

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
  const colors = useColors();
  const { t } = useTranslation("reading");
  const format = useFormat();
  const reachable = useServerReachable();
  const { day, save, saved, problem } = useStartDay(bookId, startedOn);
  const label = day
    ? t("book.started", { date: format.day(day) })
    : t("book.startedUndated");
  return (
    <View style={styles.box}>
      {reachable && !disabled ? (
        <DateChip value={day} label={label} max={max} unknown save={save} />
      ) : (
        <Text style={styles.text}>{label}</Text>
      )}
      <SavedLine shown={saved} color={colors.ink} />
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
