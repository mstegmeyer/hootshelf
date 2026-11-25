import { useTranslation } from "react-i18next";
import { Alert } from "react-native";
import type { RefusalCode } from "../../data/queue.ts";
import { saveChange } from "../sync/save-change.ts";

/**
 * Why the phone refused a reading change. `pageCount` is the one the page
 * was checked against.
 */
export function useReadingRefusal() {
  const { t } = useTranslation(["reading", "sync", "common"]);
  return (code: RefusalCode, pageCount?: number) => {
    switch (code) {
      case "not_found":
        return t("sync:notSent.reasons.notFound.book");
      case "not_reading":
        return t("refused.notReading");
      case "beyond_last_page":
        return t("refused.beyondLastPage", { count: pageCount ?? 0 });
      case "finished":
        return t("refused.finished");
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
    if (refused) Alert.alert(refusalMessage(refused));
  };
}
