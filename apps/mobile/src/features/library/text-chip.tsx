import { useTranslation } from "react-i18next";
import { FilterChip } from "./filter-chip.tsx";
import { setLibraryText, useLibraryQuery } from "./library-query.ts";

/** The words the Library was searched for in Find; nothing without them. */
export function TextChip() {
  const { t } = useTranslation("find");
  const q = useLibraryQuery().q?.trim();
  if (!q) return null;
  return (
    <FilterChip
      label={`“${q}”`}
      accessibilityLabel={t("removeText", { q })}
      chosen
      clears
      onPress={() => setLibraryText(null)}
    />
  );
}
