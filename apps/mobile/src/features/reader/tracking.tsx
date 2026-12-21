import { toIsoDate } from "@hootshelf/core";
import { randomUUID } from "expo-crypto";
import type { ReactNode } from "react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Alert, AppState } from "react-native";
import { pageAt } from "../../data/pages.ts";
import { logPageReached, setReadingStatus } from "../../data/queue.ts";
import { getMyReading } from "../../data/reading.ts";
import { localDb } from "../../local-db.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useReadingRefusal } from "../reading/refusal.ts";
import {
  askStartQuestion,
  markLogged,
  sendLogged,
} from "../reading/tracking.ts";
import { getSession, useSession } from "../session/session.ts";
import { showActionMenu } from "../shell/action-menu";
import type { Palette } from "../shell/palette.ts";
import { saveChange } from "../sync/save-change.ts";
import { ReaderButton } from "./controls.tsx";
import { jumpInReader, useReaderSession } from "./reader-session.ts";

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
  if (id !== null) markLogged();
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
    askStartQuestion(
      bookId,
      {
        title: {
          start: t("question.start"),
          again: t("question.again"),
          pickUp: t("question.pickUp"),
        },
        text: {
          start: t("question.startText"),
          again: t("question.againText"),
          pickUp: t("question.startText"),
        },
        start: {
          start: t("startReading"),
          again: t("readAgain"),
          pickUp: tReading("abandoned.pickUp"),
        },
        justLooking: t("justLooking"),
      },
      () => start.current(),
    );
  }, [shown, bookId, t, tReading]);
}

/** Whether the person is reading the book, when the top bar's "…" has nothing to offer. */
export function useIsReading(bookId: string): boolean {
  const userId = useSession().user?.id ?? "";
  return (
    useLocalData((db) => getMyReading(db, userId, bookId)?.current?.status) ===
    "reading"
  );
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
