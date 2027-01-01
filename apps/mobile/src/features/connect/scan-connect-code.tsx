import { CameraView } from "expo-camera";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  type ConnectDetails,
  parseConnectLink,
} from "../../data/connect-link.ts";
import { corners } from "../../theme.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { ScanFrame } from "../scan/scan-frame.tsx";
import { AlertText } from "../shell/announce.tsx";
import { TextButton } from "../shell/form-controls.tsx";

/**
 * The camera's place on the connect screen: a button until `open`, then the
 * camera that reads the QR code of the web app's settings. A code that is not
 * a connect link is reported and scanning goes on.
 */
export function ScanConnectCode({
  open,
  onOpen,
  onFound,
  onCancel,
  onMissing,
}: {
  /** With the camera allowed. */
  open: boolean;
  onOpen: () => void;
  onFound: (details: ConnectDetails) => void;
  onCancel: () => void;
  /** The phone turns out to have no camera. */
  onMissing: () => void;
}) {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const { t } = useTranslation("connect");

  if (!open) {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={onOpen}
        style={({ pressed }) => [styles.camera, pressed && styles.pressed]}
      >
        <ScanFrame color={colors.white} />
        <Text style={styles.open}>{t("openCamera")}</Text>
      </Pressable>
    );
  }
  return <Reading {...{ onFound, onCancel, onMissing }} />;
}

function Reading({
  onFound,
  onCancel,
  onMissing,
}: {
  onFound: (details: ConnectDetails) => void;
  onCancel: () => void;
  onMissing: () => void;
}) {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const { t } = useTranslation("connect");
  const [invalid, setInvalid] = useState(false);
  const done = useRef(false);
  const camera = useRef<CameraView>(null);

  // A phone without a camera, such as the simulator, lists no lenses.
  // biome-ignore lint/correctness/useExhaustiveDependencies: asked once
  useEffect(() => {
    camera.current
      ?.getAvailableLensesAsync()
      .then((lenses) => {
        if (lenses.length === 0) onMissing();
      })
      .catch(() => {});
  }, []);

  return (
    <View style={styles.box}>
      <View style={styles.camera}>
        <CameraView
          ref={camera}
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
          onMountError={() => {
            // An iPhone reports a restart here, after which the picture
            // comes back.
            if (process.env.EXPO_OS === "android") onMissing();
          }}
          onBarcodeScanned={({ data }) => {
            if (done.current) return;
            const details = parseConnectLink(data);
            if (details === undefined) {
              setInvalid(true);
              return;
            }
            done.current = true;
            onFound(details);
          }}
        />
        <ScanFrame color={colors.white} />
      </View>
      {invalid && (
        <AlertText style={styles.problem}>{t("invalidLink")}</AlertText>
      )}
      <TextButton label={t("scanQrCancel")} onPress={onCancel} />
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    box: { gap: 12 },
    camera: {
      minHeight: 260,
      alignItems: "center",
      justifyContent: "center",
      gap: 16,
      padding: 16,
      borderRadius: corners.card,
      overflow: "hidden",
      backgroundColor: colors.scanner,
    },
    pressed: { opacity: 0.7 },
    open: {
      fontSize: 17,
      lineHeight: 22,
      fontWeight: "600",
      textAlign: "center",
      color: colors.white,
    },
    problem: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "500",
      color: colors.danger,
    },
  }),
);
