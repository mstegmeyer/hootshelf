import { CameraView, useCameraPermissions } from "expo-camera";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Linking, StyleSheet, Text, View } from "react-native";
import {
  type ConnectDetails,
  parseConnectLink,
} from "../../data/connect-link.ts";
import { colors } from "../../theme.ts";
import { SecondaryButton, TextButton } from "./form-controls.tsx";

/**
 * A camera that reads the QR code of the web app's Account page. A code that
 * is not a connect link is reported and scanning goes on.
 */
export function ScanConnectCode({
  onFound,
  onCancel,
}: {
  onFound: (details: ConnectDetails) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation("connect");
  const [permission, requestPermission] = useCameraPermissions();
  const [invalid, setInvalid] = useState(false);
  const done = useRef(false);

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) {
      requestPermission();
    }
  }, [permission, requestPermission]);

  const denied =
    permission !== null && !permission.granted && !permission.canAskAgain;

  return (
    <View style={styles.box}>
      {permission?.granted && (
        <View style={styles.camera}>
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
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
        </View>
      )}
      {denied ? (
        <>
          <Text style={styles.problem} accessibilityRole="alert">
            {t("scanQrDenied")}
          </Text>
          <SecondaryButton
            label={t("scanQrSettings")}
            onPress={() => Linking.openSettings()}
          />
        </>
      ) : invalid ? (
        <Text style={styles.problem} accessibilityRole="alert">
          {t("invalidLink")}
        </Text>
      ) : (
        <Text style={styles.prompt}>{t("scanQrPrompt")}</Text>
      )}
      <TextButton label={t("scanQrCancel")} onPress={onCancel} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 12 },
  camera: {
    height: 260,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "#0e1110",
  },
  prompt: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
  problem: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "500",
    color: colors.danger,
  },
});
