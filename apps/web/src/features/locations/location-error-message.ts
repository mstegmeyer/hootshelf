import { useTranslation } from "react-i18next";
import { ApiError } from "../../lib/api";
import { useErrorMessage } from "../../lib/use-error-message";

/** The texts of the errors the location screens know, else the common ones. */
export function useLocationErrorMessage() {
  const { t } = useTranslation("locations");
  const errorMessage = useErrorMessage();
  return (error: Error) => {
    if (error instanceof ApiError) {
      if (error.code === "location_cycle") return t("cycle");
      if (error.code === "location_exists") return t("exists");
    }
    return errorMessage(error);
  };
}
