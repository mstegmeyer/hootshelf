import type { Standing } from "@hootshelf/core";
import { useTranslation } from "react-i18next";

/** Where the household has a found book, in words. */
export function useStandingWords() {
  const { t } = useTranslation("add");
  return (standing: Standing) => {
    if (standing.text === "here") {
      return standing.place
        ? t("where.here", { place: standing.place })
        : t("where.noPlace");
    }
    return standing.text === "file"
      ? t(`where.${standing.format}`)
      : t(`where.${standing.text}`, { person: standing.person });
  };
}
