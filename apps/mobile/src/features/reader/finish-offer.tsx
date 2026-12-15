import { router, useFocusEffect } from "expo-router";
import { type ReactNode, useCallback, useRef } from "react";
import { useTranslation } from "react-i18next";
import { getMyReading } from "../../data/reading.ts";
import { localDb } from "../../local-db.ts";
import { useLocalData } from "../../use-local-data.ts";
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
  const status = useLocalData(
    (db) => getMyReading(db, userId, bookId)?.current?.status,
  );
  const finishing = useRef(false);

  useFocusEffect(
    useCallback(() => {
      if (!finishing.current) return;
      finishing.current = false;
      if (getMyReading(localDb, userId, bookId)?.current?.status !== "reading")
        router.back();
    }, [bookId, userId]),
  );

  if (!session?.atEnd || status !== "reading") return null;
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
