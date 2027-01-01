import { normalizeIsbn } from "@hootshelf/core";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type LayoutChangeEvent,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { themed, useThemed } from "../../use-colors.ts";
import { feel } from "../shell/feel.ts";
import { TextButton } from "../shell/form-controls.tsx";
import { PlatformSymbol, type SymbolName } from "../shell/symbol.tsx";
import { refresh } from "../sync/refresh.ts";
import { Pile } from "./pile.tsx";
import { readScan, usePileState } from "./pile-store.ts";
import {
  CameraProblem,
  isBookBarcode,
  ScannerCamera,
  useScanner,
} from "./scanner.tsx";

/** The frame's colour after a code: a book for the pile, or one you have. */
const signals = { add: "#6fe0b3", owned: "#f4a93b" } as const;

/**
 * Reads one barcode after the other. Each book lands on the pile below the
 * camera, which is put on a shelf as a whole.
 */
export function ScanScreen() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("scan");
  const insets = useSafeAreaInsets();
  const scanner = useScanner();
  const { camera, torch, setTorch } = scanner;
  const [signal, setSignal] = useState<{ color: string }>();
  const [wide, setWide] = useState(false);
  const { told } = usePileState();

  // Also for what is found to be yours only once it is looked up.
  useEffect(() => {
    if (told?.kind === "scanned") setSignal({ color: signals.add });
    else if (told?.kind === "owned" || told?.kind === "onPile") {
      setSignal({ color: signals.owned });
    }
  }, [told]);

  useEffect(() => {
    // Books are looked up only while the server answers, so it asks whether it
    // does.
    refresh();
  }, []);

  useEffect(() => {
    if (!signal) return;
    const timer = setTimeout(() => setSignal(undefined), 1500);
    return () => clearTimeout(timer);
  }, [signal]);

  const onCode = (code: string) => {
    const outcome = readScan(isBookBarcode(code) ? normalizeIsbn(code) : null);
    feel(
      outcome === "add" ? "done" : outcome === "notIsbn" ? "press" : "failed",
    );
  };

  const measure = ({ nativeEvent: { layout } }: LayoutChangeEvent) =>
    setWide(layout.width > layout.height);

  const round = (
    label: string,
    symbol: SymbolName,
    onPress: () => void,
    selected?: boolean,
  ) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={styles.round}
    >
      <PlatformSymbol
        name={symbol}
        size={22}
        color={selected ? signals.add : "#ffffff"}
      />
    </Pressable>
  );

  const color = signal?.color ?? "#ffffff";
  const noCamera = camera === "denied" || camera === "unavailable";

  return (
    <View style={[styles.screen, wide && styles.side]} onLayout={measure}>
      <ScannerCamera scanner={scanner} onCode={onCode} />
      <View style={styles.view}>
        <View
          style={[
            styles.top,
            {
              paddingTop: insets.top + 8,
              paddingLeft: Math.max(insets.left, 14),
              paddingRight: Math.max(insets.right, 14),
            },
          ]}
        >
          {round(t("close"), "xmark", () => router.back())}
          {camera === "running" &&
            round(
              t("torch"),
              torch ? "bolt.fill" : "bolt",
              () => setTorch(!torch),
              torch,
            )}
        </View>
        <View style={styles.middle} pointerEvents="none">
          {camera === "running" && (
            <View style={styles.frame}>
              {(
                ["topLeft", "topRight", "bottomLeft", "bottomRight"] as const
              ).map((corner) => (
                <View
                  key={corner}
                  style={[
                    styles.corner,
                    styles[corner],
                    { borderColor: color },
                  ]}
                />
              ))}
            </View>
          )}
        </View>
      </View>
      <Pile style={wide ? styles.beside : undefined}>
        {noCamera && (
          <>
            <CameraProblem scanner={scanner} />
            <TextButton
              label={t("withoutScanning")}
              onPress={() => router.push("/add-book")}
            />
          </>
        )}
      </Pile>
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.scanner },
    side: { flexDirection: "row" },
    view: { flex: 1, minHeight: 0, minWidth: 0 },
    beside: {
      width: 380,
      maxHeight: "100%",
      alignSelf: "stretch",
      justifyContent: "flex-end",
      borderTopRightRadius: 0,
      borderBottomLeftRadius: 30,
    },
    top: {
      flexDirection: "row",
      justifyContent: "space-between",
      zIndex: 1,
    },
    round: {
      width: 48,
      height: 48,
      borderRadius: 24,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: "rgba(0, 0, 0, 0.45)",
    },
    // Clipped when the tray leaves it little room.
    middle: {
      flex: 1,
      overflow: "hidden",
      alignItems: "center",
      justifyContent: "center",
    },
    frame: { width: 250, maxWidth: "100%", height: 160 },
    corner: { position: "absolute", width: 34, height: 34 },
    topLeft: {
      top: 0,
      left: 0,
      borderTopWidth: 4,
      borderLeftWidth: 4,
      borderTopLeftRadius: 22,
    },
    topRight: {
      top: 0,
      right: 0,
      borderTopWidth: 4,
      borderRightWidth: 4,
      borderTopRightRadius: 22,
    },
    bottomLeft: {
      bottom: 0,
      left: 0,
      borderBottomWidth: 4,
      borderLeftWidth: 4,
      borderBottomLeftRadius: 22,
    },
    bottomRight: {
      bottom: 0,
      right: 0,
      borderBottomWidth: 4,
      borderRightWidth: 4,
      borderBottomRightRadius: 22,
    },
  }),
);
