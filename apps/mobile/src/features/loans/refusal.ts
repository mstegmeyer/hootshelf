import { useTranslation } from "react-i18next";
import type { RefusalCode } from "../../data/queue.ts";

/** Why the phone refused to lend a copy or to mark a loan returned. */
export function useLoanRefusal(change: "lend" | "return" | "edit") {
  const { t } = useTranslation(["loans", "sync", "common"]);
  return (code: RefusalCode) => {
    switch (code) {
      case "not_found":
        return change === "lend"
          ? t("sync:notSent.reasons.notFound.copy")
          : t("sync:notSent.reasons.notFound.loan");
      case "copy_lent":
        return t("lend.copyLent");
      case "returned":
        return t("refused.returned");
      case "ends_before_start":
        return t("endBeforeStart");
      case "due_before_start":
        return t("dueBeforeStart");
      case "invalid":
        return t("refused.invalid");
      default:
        return t("common:errors.generic");
    }
  };
}
