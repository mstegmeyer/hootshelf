import { createContext, type ReactNode, useContext } from "react";
import { StyleSheet, Text, View } from "react-native";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { Chevron } from "./chevron.tsx";
import { PlatformSymbol, type SymbolName } from "./symbol.tsx";

/**
 * How wide the column of the pictograms is, and how far from the words: that of
 * the picture above, so that the words below it line up with those beside it.
 */
export const FactColumn = createContext({ width: 20, gap: 10 });

/** What a card knows, under a pictogram that says what it is. */
export function FactLine({
  symbol,
  text,
  isMissing = false,
  opens = false,
  children,
}: {
  symbol: SymbolName;
  text?: string;
  /** For words that offer to add what is not there yet. */
  isMissing?: boolean;
  /** A press shows what else it could be. */
  opens?: boolean;
  /** In place of the text, such as the field it becomes. */
  children?: ReactNode;
}) {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const { width, gap } = useContext(FactColumn);
  return (
    <View style={[styles.line, { gap }]}>
      <View style={[styles.symbol, { width }]}>
        <PlatformSymbol
          name={symbol}
          size={18}
          color={colors.inkMuted}
          contain
        />
      </View>
      {children ?? (
        <View style={styles.words}>
          <Text style={[styles.text, isMissing && styles.missing]}>{text}</Text>
          {opens && (
            <View style={styles.chevron}>
              <Chevron direction="down" />
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    line: { flexDirection: "row", alignItems: "center", minHeight: 44 },
    symbol: { alignItems: "center" },
    words: {
      flexShrink: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    text: { flexShrink: 1, fontSize: 15, lineHeight: 20, color: colors.ink },
    missing: { fontWeight: "600", color: colors.accent },
    // The arrowhead's corner hangs below its middle.
    chevron: { marginTop: -4 },
  }),
);
