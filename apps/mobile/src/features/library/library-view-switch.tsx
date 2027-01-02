import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { pageMargin } from "../shell/layout.ts";
import { SegmentedControl } from "../shell/segmented-control.tsx";
import { setLibraryView, useLibraryView } from "./library-view.ts";
import { TextChip } from "./text-chip.tsx";

/** Chooses between the two ways to see the library. */
export function LibraryViewSwitch() {
  const { t } = useTranslation("library");
  const view = useLibraryView();
  return (
    <View style={styles.switch}>
      <SegmentedControl
        label={t("shelves.view")}
        options={[
          { value: "covers", label: t("shelves.covers") },
          { value: "shelves", label: t("shelves.shelves") },
        ]}
        value={view}
        onChange={setLibraryView}
      />
      {/* Covers has it before its filters. */}
      {view === "shelves" && (
        <View style={styles.text}>
          <TextChip />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  switch: { paddingHorizontal: pageMargin },
  text: { alignItems: "flex-start", paddingTop: 8 },
});
