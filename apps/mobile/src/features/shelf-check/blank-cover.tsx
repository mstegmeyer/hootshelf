import { StyleSheet, View } from "react-native";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { PlatformSymbol } from "../shell/symbol.tsx";

/** Stands in for the cover of a book known only by its barcode. */
export function BlankCover({ width }: { width: number }) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  return (
    <View style={[styles.cover, { width, height: width * 1.5 }]}>
      <PlatformSymbol
        name="barcode.viewfinder"
        size={width * 0.45}
        color={colors.inkMuted}
      />
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    cover: {
      borderWidth: 1.5,
      borderStyle: "dashed",
      borderColor: colors.control,
      borderRadius: 4,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
  }),
);
