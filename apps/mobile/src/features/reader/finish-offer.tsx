import { router, useFocusEffect } from "expo-router";
import { type ReactNode, useCallback, useRef } from "react";
import { useTranslation } from "react-i18next";
import { getMyReading } from "../../data/reading.ts";
import { localDb } from "../../local-db.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useIsCleared } from "../reading/clear-status.ts";
import { useSession } from "../session/session.ts";
import type { Palette } from "../shell/palette.ts";
import { Capsule } from "./controls.tsx";
import { useReaderSession } from "./reader-session.ts";

/** "Finish book" on the last page of a book being read; closes the reader once the book is finished. */
export function FinishOffer({ palette }: { palette: Palette }): ReactNode {
  const { t } = useTranslation("reader");
  const session = useReaderSession();
  const userId = useSession().user?.id ?? "";
  const bookId = session?.bookId ?? "";
  const current = useLocalData((db) =>
    getMyReading(db, userId, bookId),
  )?.current;
  const isCleared = useIsCleared();
  const isReading = current?.status === "reading" && !isCleared(current);
  const finishing = useRef(false);

  useFocusEffect(
    useCallback(() => {
      if (!finishing.current) return;
      finishing.current = false;
      if (getMyReading(localDb, userId, bookId)?.current?.status !== "reading")
        router.back();
    }, [bookId, userId]),
  );

  if (!session?.atEnd || !isReading) return null;
  return (
    <Capsule
      label={t("finishBook")}
      palette={palette}
      onPress={() => {
        finishing.current = true;
        router.push({ pathname: "/finish-date", params: { bookId } });
      }}
    />
  );
}
