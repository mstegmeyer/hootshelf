import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { pageMargin } from "../shell/layout.ts";
import { SegmentedControl } from "../shell/segmented-control.tsx";
import { setLibraryView, useLibraryView } from "./library-view.ts";

/** Chooses between the two ways to see the library. */
export function LibraryViewSwitch() {
  const { t } = useTranslation("library");
  return (
    <View style={styles.switch}>
      <SegmentedControl
        label={t("shelves.view")}
        options={[
          { value: "covers", label: t("shelves.covers") },
          { value: "shelves", label: t("shelves.shelves") },
        ]}
        value={useLibraryView()}
        onChange={setLibraryView}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  switch: { paddingHorizontal: pageMargin },
});
