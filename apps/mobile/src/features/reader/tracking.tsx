import { toIsoDate } from "@hootshelf/core";
import { randomUUID } from "expo-crypto";
import type { ReactNode } from "react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Alert, AppState } from "react-native";
import { pageAt } from "../../data/pages.ts";
import { logPageReached, setReadingStatus } from "../../data/queue.ts";
import {
  answerJustLooking,
  readerQuestion,
} from "../../data/reader-question.ts";
import { getMyReading } from "../../data/reading.ts";
import { dataChanged } from "../../data/version.ts";
import { localDb } from "../../local-db.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useReadingRefusal } from "../reading/refusal.ts";
import { getSession, onSessionReset, useSession } from "../session/session.ts";
import { showActionMenu } from "../shell/action-menu";
import { refresh } from "../sync/refresh.ts";
import { saveChange } from "../sync/save-change.ts";
import { ReaderButton } from "./controls.tsx";
import type { Palette } from "./palette.ts";
import { jumpInReader, useReaderSession } from "./reader-session.ts";

let logged = false;

// Progress logged before the phone's copy is emptied went with it.
onSessionReset(() => {
  logged = false;
});

/** Logs the page a turn reached while the person is reading the book; `filePages` (a PDF's) stands in for a missing page count. */
export function logTurn(
  bookId: string,
  pageCount: number | null,
  fraction: number,
  filePages: number | null = null,
) {
  const userId = getSession().user?.id;
  const pages = pageCount ?? filePages;
  if (pages === null || !userId) return;
  const id = logPageReached(
    localDb,
    { userId, newId: randomUUID },
    {
      bookId,
      date: toIsoDate(new Date()),
      page: pageAt(fraction, pages),
      ...(pageCount === null && { pageCount: pages }),
    },
  );
  if (id !== null) logged = true;
}

function sendLogged() {
  if (!logged) return;
  logged = false;
  dataChanged();
  void refresh();
}

function useStartReading(bookId: string) {
  const refusalMessage = useReadingRefusal();
  return () => {
    const status = getMyReading(localDb, getSession().user?.id ?? "", bookId)
      ?.current?.status;
    const refused = saveChange((db, actor) =>
      setReadingStatus(db, actor, {
        bookId,
        status: "reading",
        date: toIsoDate(new Date()),
      }),
    );
    if (refused) Alert.alert(refusalMessage(refused));
    else if (status === "read") jumpInReader({ fraction: 0 }, false);
  };
}

/** Asks the start question once the book is shown; sends logged progress when the reader closes or the app goes to the background. */
export function useReaderTracking(bookId: string) {
  const { t } = useTranslation("reader");
  const { t: tReading } = useTranslation("reading");
  const userId = useSession().user?.id ?? "";
  const session = useReaderSession();
  const shown = session?.place != null;
  const asked = useRef(false);
  const startNow = useStartReading(bookId);
  const start = useRef(startNow);
  start.current = startNow;

  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "background") sendLogged();
    });
    return () => {
      listener.remove();
      sendLogged();
    };
  }, []);

  useEffect(() => {
    if (!shown || asked.current) return;
    asked.current = true;
    const question = readerQuestion(localDb, userId, bookId);
    if (!question) return;
    const title = {
      start: t("question.start"),
      again: t("question.again"),
      pickUp: t("question.pickUp"),
    }[question];
    const text = {
      start: t("question.startText"),
      again: t("question.againText"),
      pickUp: t("question.startText"),
    }[question];
    const startLabel = {
      start: t("startReading"),
      again: t("readAgain"),
      pickUp: tReading("abandoned.pickUp"),
    }[question];
    Alert.alert(title, text, [
      {
        text: t("justLooking"),
        style: "cancel",
        onPress: () => answerJustLooking(localDb, userId, bookId),
      },
      { text: startLabel, isPreferred: true, onPress: () => start.current() },
    ]);
  }, [shown, userId, bookId, t, tReading]);
}

/** The top bar's "…" with "Start reading" or "Read again"; nothing while the book is being read. */
export function StartMenuButton({ palette }: { palette: Palette }): ReactNode {
  const { t } = useTranslation(["reader", "reading", "common"]);
  const session = useReaderSession();
  const userId = useSession().user?.id ?? "";
  const bookId = session?.bookId ?? "";
  const status = useLocalData(
    (db) => getMyReading(db, userId, bookId)?.current?.status,
  );
  const start = useStartReading(bookId);
  if (!session || status === "reading") return null;
  const label =
    status === "read"
      ? t("reader:readAgain")
      : status === "abandoned"
        ? t("reading:abandoned.pickUp")
        : t("reader:startReading");
  return (
    <ReaderButton
      label={t("reader:more")}
      palette={palette}
      symbol="ellipsis"
      onPress={() =>
        showActionMenu({
          title: session.title,
          actions: [{ label, onPress: start }],
          cancel: t("common:form.cancel"),
        })
      }
    />
  );
}
