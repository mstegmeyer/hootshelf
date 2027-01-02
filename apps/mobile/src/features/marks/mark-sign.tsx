import type { HighlightColour } from "@hootshelf/core";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { PlatformSymbol } from "../shell/symbol.tsx";
import { useTints } from "./swatches.tsx";

/** A highlight's colour or a bookmark's ribbon, beside its entry. */
export function MarkSign({
  colour,
  ribbon,
  color,
}: {
  colour: HighlightColour | null;
  /** Whether a mark without a colour shows the ribbon. */
  ribbon: boolean;
  color: string;
}) {
  const { t } = useTranslation("marks");
  const tints = useTints();
  return (
    <View style={styles.sign}>
      {colour ? (
        <View
          accessible
          accessibilityLabel={t("highlight")}
          style={[
            styles.swatch,
            { backgroundColor: tints[colour], borderColor: color },
          ]}
        />
      ) : (
        ribbon && (
          <View accessible accessibilityLabel={t("bookmarks")}>
            <PlatformSymbol name="bookmark.fill" size={16} color={color} />
          </View>
        )
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  sign: { width: 16, alignItems: "center", alignSelf: "flex-start" },
  swatch: { width: 14, height: 18, borderRadius: 3, borderWidth: 1 },
});
