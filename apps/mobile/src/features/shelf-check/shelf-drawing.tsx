import { StyleSheet, View } from "react-native";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { PlatformSymbol, type SymbolName } from "../shell/symbol.tsx";

const spines = [
  { left: 18, height: 86, width: 20, backgroundColor: "#6e2f2a" },
  { left: 40, height: 72, width: 26, backgroundColor: "#2e4a62" },
  { left: 68, height: 92, width: 18, backgroundColor: "#8a5a1f" },
  { left: 88, height: 78, width: 22, backgroundColor: "#2f4a3e" },
  { left: 230, height: 80, width: 24, backgroundColor: "#5b3a5e" },
  { left: 256, height: 90, width: 20, backgroundColor: "#36514a" },
  { left: 278, height: 70, width: 22, backgroundColor: "#a0522d" },
];
const ticks = [
  { left: 16, top: 26 },
  { left: 41, top: 40 },
  { left: 65, top: 20 },
  { left: 87, top: 34 },
];
const bars = [2, 1, 3, 1, 1, 2, 1, 3, 2, 1].map((width, index) => ({
  key: index,
  width,
}));

/**
 * What a check does, as a picture: books found, one missing, and one that
 * belongs elsewhere. Made of views, since the app draws no vector graphics.
 */
export function ShelfDrawing({ label }: { label: string }) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={styles.drawing}
    >
      <View style={styles.board} />
      {spines.map((spine) => (
        <View key={spine.left} style={[styles.spine, spine]} />
      ))}
      <View style={[styles.spine, styles.gap]} />
      <View style={styles.phone} />
      <View style={styles.barcode}>
        {bars.map(({ key, width }) => (
          <View key={key} style={[styles.bar, { width }]} />
        ))}
      </View>
      <View style={styles.scanLine} />
      {ticks.map((position) => (
        <Badge
          key={position.left}
          icon="checkmark"
          color={colors.onAccent}
          style={[position, { backgroundColor: colors.accent }]}
        />
      ))}
      <Badge
        icon="mappin"
        color={colors.lentTint}
        style={[{ left: 230, top: 32 }, { backgroundColor: colors.lent }]}
      />
    </View>
  );
}

function Badge({
  icon,
  color,
  style,
}: {
  icon: SymbolName;
  color: string;
  style: { left?: number; top?: number; backgroundColor?: string }[];
}) {
  const styles = useThemed(themedStyles);
  return (
    <View style={[styles.badge, style]}>
      <PlatformSymbol name={icon} size={12} color={color} contain />
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    drawing: { width: 306, height: 158, alignSelf: "center" },
    board: {
      position: "absolute",
      left: 6,
      right: 6,
      bottom: 8,
      height: 6,
      borderRadius: 2,
      backgroundColor: colors.control,
    },
    spine: { position: "absolute", bottom: 14, borderRadius: 2 },
    gap: {
      left: 114,
      width: 20,
      height: 82,
      borderWidth: 1.5,
      borderStyle: "dashed",
      borderColor: colors.control,
    },
    phone: {
      position: "absolute",
      left: 146,
      top: 18,
      width: 74,
      height: 126,
      borderWidth: 3,
      borderRadius: 12,
      borderColor: colors.ink,
      backgroundColor: colors.scanner,
    },
    barcode: {
      position: "absolute",
      left: 157,
      top: 52,
      width: 52,
      height: 42,
      borderRadius: 3,
      paddingHorizontal: 6,
      paddingTop: 6,
      flexDirection: "row",
      justifyContent: "space-between",
      backgroundColor: colors.white,
    },
    bar: { height: 24, backgroundColor: colors.scanner },
    scanLine: {
      position: "absolute",
      left: 152,
      top: 69,
      width: 62,
      height: 3,
      borderRadius: 1.5,
      backgroundColor: colors.scanHighlight,
    },
    badge: {
      position: "absolute",
      width: 24,
      height: 24,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
    },
  }),
);
