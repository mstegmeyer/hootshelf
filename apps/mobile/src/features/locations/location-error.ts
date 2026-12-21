import { useTranslation } from "react-i18next";
import { errorCode, useErrorMessage } from "../server/call.ts";

/** Translates server errors for location changes, including cycle and missing target. */
export function useLocationError() {
  const { t } = useTranslation("locations");
  const errorMessage = useErrorMessage();
  return (error: Error) => {
    const code = errorCode(error);
    if (code === "location_cycle") return t("cycle");
    if (code === "location_exists") return t("exists");
    if (code === "not_found") return t("notFound");
    return errorMessage(error);
  };
}
