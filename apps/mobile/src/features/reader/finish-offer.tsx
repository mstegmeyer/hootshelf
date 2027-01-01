import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { getMyReading } from "../../data/reading.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useIsCleared } from "../reading/clear-status.ts";
import { useReadingRefusal } from "../reading/refusal.ts";
import { useFinish } from "../reading/use-finish.ts";
import { useSession } from "../session/session.ts";
import type { Palette } from "../shell/palette.ts";
import { showSnackbar } from "../shell/snackbar.tsx";
import { Capsule } from "./controls.tsx";
import { useReaderSession } from "./reader-session.ts";

/** "Finish book" on the last page of a book being read. */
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
  const finish = useFinish();
  const refusalMessage = useReadingRefusal();

  if (!session?.atEnd || !isReading) return null;
  return (
    <Capsule
      label={t("finishBook")}
      palette={palette}
      onPress={() => {
        const { refused } = finish({ id: bookId }, { status: "reading" });
        if (refused) {
          showSnackbar({ message: refusalMessage(refused), tone: "error" });
        }
      }}
    />
  );
}
