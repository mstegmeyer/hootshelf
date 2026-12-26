import { toIsoDate } from "@hootshelf/core";
import { randomUUID } from "expo-crypto";
import type { ReactNode } from "react";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { AppState } from "react-native";
import { pageAt } from "../../data/pages.ts";
import { logPageReached } from "../../data/queue.ts";
import { getMyReading } from "../../data/reading.ts";
import { localDb } from "../../local-db.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useStartReadThrough } from "../reading/start-bar.tsx";
import { markLogged, sendLogged } from "../reading/tracking.ts";
import { getSession, useSession } from "../session/session.ts";
import type { Palette } from "../shell/palette.ts";
import { Capsule } from "./controls.tsx";
import { jumpInReader } from "./reader-session.ts";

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

export function useStartReading(bookId: string) {
  const startReadThrough = useStartReadThrough();
  return () => {
    const status = getMyReading(localDb, getSession().user?.id ?? "", bookId)
      ?.current?.status;
    if (startReadThrough(bookId) && status === "read") {
      jumpInReader({ fraction: 0 }, false);
    }
  };
}

/** Sends logged progress when the reader closes or the app goes to the background. */
export function useReaderTracking() {
  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "background") sendLogged();
    });
    return () => {
      listener.remove();
      sendLogged();
    };
  }, []);
}

/** "Start reading", "Read again" or "Pick up again" over the page; nothing while the book is being read. */
export function StartCapsule({
  bookId,
  palette,
}: {
  bookId: string;
  palette: Palette;
}): ReactNode {
  const { t } = useTranslation(["reader", "reading"]);
  const userId = useSession().user?.id ?? "";
  const status = useLocalData(
    (db) => getMyReading(db, userId, bookId)?.current?.status,
  );
  const start = useStartReading(bookId);
  if (status === "reading") return null;
  const label =
    status === "read"
      ? t("reader:readAgain")
      : status === "abandoned"
        ? t("reading:abandoned.pickUp")
        : t("reader:startReading");
  return <Capsule label={label} palette={palette} onPress={start} />;
}
