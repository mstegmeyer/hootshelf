import { useTranslation } from "react-i18next";
import { ApiError } from "../../lib/api";
import { useErrorMessage } from "../../lib/use-error-message";

/** A loan's refusals that the person can do something about, in words. */
export function useLoanErrorMessage() {
  const { t } = useTranslation("loans");
  const errorMessage = useErrorMessage();
  return (error: Error) => {
    if (error instanceof ApiError) {
      if (error.code === "due_before_start") return t("dueBeforeStart");
      if (error.code === "ends_before_start") return t("endBeforeStart");
      if (error.code === "copy_lent") return t("lend.copyLent");
      if (error.code === "conflict") return t("copyGone");
    }
    return errorMessage(error);
  };
}
