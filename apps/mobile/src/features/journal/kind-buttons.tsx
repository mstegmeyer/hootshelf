import { useTranslation } from "react-i18next";
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useFormat } from "../../format.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { feel } from "../shell/feel.ts";
import { pageMargin, readableWidth } from "../shell/layout.ts";
import { usePaneWidth } from "../shell/pane-width.tsx";
import { PlatformSymbol, type SymbolName } from "../shell/symbol.tsx";
import { kindColumns, kindGap, type ReadKind } from "./year-shelf-layout.ts";

const symbols = {
  all: "books.vertical",
  print: "book.closed",
  ebook: "ipad",
  audiobook: "headphones",
  none: null,
} as const satisfies Record<ReadKind | "all", SymbolName | null>;

/**
 * Picks out the books of one kind on the shelf. They are counted even while one
 * is picked out, so that the year stays in view.
 */
export function KindButtons({
  total,
  kinds,
  chosen,
  onChoose,
}: {
  total: number;
  kinds: { kind: ReadKind; count: number }[];
  chosen: ReadKind | null;
  onChoose: (kind: ReadKind | null) => void;
}) {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const { t } = useTranslation(["journal", "statistics"]);
  const format = useFormat();
  const { fontScale } = useWindowDimensions();
  const room = Math.min(usePaneWidth(), readableWidth) - 2 * pageMargin;
  const buttons = [{ kind: null, count: total }, ...kinds];
  const columns = kindColumns(buttons.length, room, fontScale);
  const width = Math.floor((room - kindGap * (columns - 1)) / columns);

  return (
    <View style={styles.buttons}>
      {buttons.map(({ kind, count }) => {
        const pressed = kind === chosen;
        const color = pressed ? colors.onInk : colors.ink;
        const symbol = symbols[kind ?? "all"];
        const word =
          kind === "none"
            ? t("statistics:byFormat.none")
            : t(`kinds.${kind ?? "all"}`);
        return (
          <Pressable
            key={kind}
            accessibilityRole="button"
            accessibilityLabel={t("statistics:charts.monthBooks", {
              month: word,
              count,
            })}
            accessibilityState={{ selected: pressed }}
            onPress={() => {
              feel("tick");
              onChoose(pressed ? null : kind);
            }}
            style={[styles.button, { width }, pressed && styles.pressed]}
          >
            <View style={styles.count}>
              {symbol && (
                <PlatformSymbol name={symbol} size={17} color={color} contain />
              )}
              <Text style={[styles.number, { color }]}>
                {format.number(count)}
              </Text>
            </View>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
              style={[styles.word, { color }]}
            >
              {word}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    buttons: { flexDirection: "row", flexWrap: "wrap", gap: kindGap },
    button: {
      minHeight: 56,
      paddingVertical: 8,
      paddingHorizontal: 5,
      borderRadius: 16,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.raised,
    },
    pressed: { backgroundColor: colors.ink },
    count: { flexDirection: "row", alignItems: "center", gap: 6 },
    number: {
      fontSize: 18,
      lineHeight: 23,
      fontWeight: "600",
      fontVariant: ["tabular-nums"],
    },
    word: { fontSize: 13.5, lineHeight: 18, fontWeight: "500" },
  }),
);
