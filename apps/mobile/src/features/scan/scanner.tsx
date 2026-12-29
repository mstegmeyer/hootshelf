import { type BarcodeScanningResult, CameraView } from "expo-camera";
import { router, useIsFocused } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StatusBar, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useCameraAccess } from "../camera/use-camera-access.ts";
import { AlertText } from "../shell/announce.tsx";
import { SecondaryButton } from "../shell/form-controls.tsx";
import { PlatformSymbol } from "../shell/symbol.tsx";

// The camera sees a code many times a second: it counts once while it stays
// in view, and again once it was gone for 1.5 seconds.
const goneAfter = 1500;

function useBarcodeReader(onCode: (code: string) => void) {
  // By code, since a shop's sticker may be in view beside the ISBN.
  const seenAt = useRef(new Map<string, number>());
  return ({ data }: BarcodeScanningResult) => {
    const now = Date.now();
    const before = seenAt.current.get(data) ?? 0;
    seenAt.current.set(data, now);
    if (now - before > goneAfter) onCode(data);
  };
}

export const isBookBarcode = (code: string) => /^97[89]\d{10}$/.test(code);

/** The camera of a full-screen barcode scanner and its light. */
export function useScanner() {
  const access = useCameraAccess();
  const [unavailable, setUnavailable] = useState(false);
  const [ready, setReady] = useState(false);
  const [torch, setTorch] = useState(false);
  const { step } = access;
  const camera: "asking" | "running" | "denied" | "unavailable" =
    step === "granted"
      ? unavailable
        ? "unavailable"
        : ready
          ? "running"
          : "asking"
      : step === "denied-retry" || step === "denied-settings"
        ? "denied"
        : "asking";
  return { access, camera, setUnavailable, setReady, torch, setTorch };
}

type Scanner = ReturnType<typeof useScanner>;

/** The camera's picture behind the whole screen. */
export function ScannerCamera({
  scanner,
  onCode,
}: {
  scanner: Scanner;
  onCode: (code: string) => void;
}) {
  const focused = useIsFocused();
  const cameraView = useRef<CameraView>(null);
  const readBarcode = useBarcodeReader(onCode);
  const { access, camera, torch, setReady, setUnavailable } = scanner;

  // A phone without a camera, such as the simulator, never gets the camera
  // ready; it lists no lenses either.
  useEffect(() => {
    if (access.step !== "granted") return;
    cameraView.current
      ?.getAvailableLensesAsync()
      .then((lenses) => setUnavailable(lenses.length === 0))
      .catch(() => {});
  }, [access.step, setUnavailable]);

  return (
    <>
      {/* The screen option for this works only on iOS. */}
      {process.env.EXPO_OS === "android" && (
        <StatusBar barStyle="light-content" />
      )}
      {access.step === "granted" && camera !== "unavailable" && (
        <CameraView
          ref={cameraView}
          style={StyleSheet.absoluteFill}
          active={focused}
          enableTorch={torch}
          barcodeScannerSettings={{ barcodeTypes: ["ean13", "ean8"] }}
          onBarcodeScanned={focused ? readBarcode : undefined}
          onCameraReady={() => setReady(true)}
          onMountError={() => setUnavailable(true)}
        />
      )}
    </>
  );
}

/** Closes the scanner, names it and switches the light. */
export function ScannerHeader({
  scanner,
  title,
}: {
  scanner: Scanner;
  title: string;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("scan");
  const { camera, torch, setTorch } = scanner;
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.header,
        {
          paddingLeft: Math.max(insets.left, 8),
          paddingRight: Math.max(insets.right, 8),
        },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("close")}
        onPress={() => router.back()}
        style={styles.headerButton}
      >
        <PlatformSymbol name="xmark" size={22} color={colors.white} />
      </Pressable>
      <Text
        style={styles.title}
        accessibilityRole="header"
        numberOfLines={1}
        // Two times 22 fill the header.
        maxFontSizeMultiplier={2}
      >
        {title}
      </Text>
      {camera === "running" ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("torch")}
          accessibilityState={{ selected: torch }}
          onPress={() => setTorch(!torch)}
          style={styles.headerButton}
        >
          <PlatformSymbol
            name={torch ? "bolt.fill" : "bolt"}
            size={22}
            color={torch ? colors.scanHighlight : colors.white}
          />
        </Pressable>
      ) : (
        <View style={styles.headerButton} />
      )}
    </View>
  );
}

/** Why there is no picture, and the way to allow the camera. */
export function CameraProblem({ scanner }: { scanner: Scanner }) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("scan");
  const { access, camera } = scanner;
  if (camera === "unavailable") {
    return <AlertText style={styles.text}>{t("unavailable")}</AlertText>;
  }
  return (
    <>
      <AlertText style={styles.text}>
        {t(process.env.EXPO_OS === "android" ? "deniedAndroid" : "denied")}
      </AlertText>
      {access.step === "denied-retry" ? (
        <SecondaryButton label={t("allowCamera")} onPress={access.request} />
      ) : (
        <SecondaryButton
          label={t("openSettings")}
          onPress={access.openSettings}
        />
      )}
    </>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    header: {
      height: 44,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    headerButton: {
      width: 44,
      height: 44,
      alignItems: "center",
      justifyContent: "center",
    },
    title: {
      flexShrink: 1,
      fontSize: 16,
      lineHeight: 22,
      fontWeight: "600",
      color: colors.white,
    },
    text: { fontSize: 14, lineHeight: 20, color: colors.ink },
  }),
);
