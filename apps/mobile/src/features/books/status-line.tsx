import {
  type StyleProp,
  StyleSheet,
  Text,
  type TextProps,
  type TextStyle,
  View,
} from "react-native";
import { useColors } from "../../use-colors.ts";
import { PlatformSymbol } from "../shell/symbol.tsx";

const symbols = {
  lent: "arrow.up.right",
  location: "mappin",
  finished: "checkmark",
} as const;

/**
 * A short status behind its pictogram, as the web's. With a `label`, the
 * sentence the pictogram stands for, the line is read out as that.
 */
export function StatusLine({
  icon,
  label,
  color: givenColor,
  style,
  children,
  ...text
}: Pick<TextProps, "numberOfLines" | "maxFontSizeMultiplier"> & {
  icon: keyof typeof symbols;
  label?: string;
  color?: string;
  style: StyleProp<TextStyle>;
  children: string;
}) {
  const colors = useColors();
  const color = givenColor ?? colors.inkMuted;
  return (
    <View
      accessible={label !== undefined}
      accessibilityLabel={label}
      style={styles.line}
    >
      <PlatformSymbol name={symbols[icon]} size={12} color={color} contain />
      <Text {...text} style={[style, styles.text]}>
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", gap: 4 },
  text: { flexShrink: 1 },
});
