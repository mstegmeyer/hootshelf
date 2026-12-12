import { useTranslation } from "react-i18next";
import { ApiError } from "./api";

/** A translated message for errors a screen does not handle itself. */
export function useErrorMessage() {
  const { t } = useTranslation(["common", "demo"]);
  return (error: Error) => {
    if (error instanceof ApiError) {
      if (error.code === "demo_locked") return t("demo:locked");
      if (error.code === "demo_full") return t("demo:full");
      return t("errors.generic");
    }
    return t("errors.network");
  };
}
