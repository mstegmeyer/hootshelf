import { useTranslation } from "react-i18next";
import type { RefusalCode } from "../../data/queue.ts";
import { useFormat } from "../../format.ts";
import { showSnackbar } from "../shell/snackbar.tsx";
import { saveChange } from "../sync/save-change.ts";

/**
 * Why the phone refused a reading change. `pageCount` and `duration` are the
 * ones the page or the time was checked against.
 */
export function useReadingRefusal() {
  const { t } = useTranslation(["reading", "sync", "common"]);
  const format = useFormat();
  return (code: RefusalCode, pageCount?: number, duration?: number | null) => {
    switch (code) {
      case "not_found":
        return t("sync:notSent.reasons.notFound.book");
      case "not_reading":
        return t("refused.notReading");
      case "beyond_last_page":
        return t("refused.beyondLastPage", { count: pageCount ?? 0 });
      case "beyond_end":
        return t("refused.beyondEnd", { total: format.length(duration ?? 0) });
      case "finished":
        return t("refused.finished");
      case "not_finished":
        return t("refused.notFinished");
      case "ends_before_start":
        return t("refused.endsBeforeStart");
      case "day_in_future":
        return t("common:errors.dayInFuture");
      case "invalid":
        return t("refused.invalid");
      default:
        return t("common:errors.generic");
    }
  };
}

/** Saves a reading change made by a list's button, which has no room to say why the phone refused it. */
export function useSaveFromList() {
  const refusalMessage = useReadingRefusal();
  return (change: Parameters<typeof saveChange>[0]) => {
    const refused = saveChange(change);
    if (refused) {
      showSnackbar({ message: refusalMessage(refused), tone: "error" });
    }
  };
}
