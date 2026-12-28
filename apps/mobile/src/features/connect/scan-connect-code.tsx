import { CameraView } from "expo-camera";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import {
  type ConnectDetails,
  parseConnectLink,
} from "../../data/connect-link.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useCameraAccess } from "../camera/use-camera-access.ts";
import { AlertText } from "../shell/announce.tsx";
import { SecondaryButton, TextButton } from "../shell/form-controls.tsx";

/**
 * A camera that reads the QR code of the web app's settings. A code that
 * is not a connect link is reported and scanning goes on.
 */
export function ScanConnectCode({
  onFound,
  onCancel,
}: {
  onFound: (details: ConnectDetails) => void;
  onCancel: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["connect", "scan"]);
  const { step, request, openSettings } = useCameraAccess();
  const [invalid, setInvalid] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const done = useRef(false);

  const denied = step === "denied-retry" || step === "denied-settings";

  return (
    <View style={styles.box}>
      {step === "granted" && !unavailable && (
        <View style={styles.camera}>
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
            onMountError={() => {
              // An iPhone always has a camera; it reports a restart here,
              // after which the picture comes back.
              if (process.env.EXPO_OS === "android") setUnavailable(true);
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
        </View>
      )}
      {denied ? (
        <>
          <AlertText style={styles.problem}>
            {t(
              process.env.EXPO_OS === "android"
                ? "scanQrDeniedAndroid"
                : "scanQrDenied",
            )}
          </AlertText>
          {step === "denied-retry" ? (
            <SecondaryButton label={t("scanQrAllow")} onPress={request} />
          ) : (
            <SecondaryButton
              label={t("scanQrSettings")}
              onPress={openSettings}
            />
          )}
        </>
      ) : unavailable ? (
        <AlertText style={styles.problem}>{t("scan:unavailable")}</AlertText>
      ) : invalid ? (
        <AlertText style={styles.problem}>{t("invalidLink")}</AlertText>
      ) : (
        <Text style={styles.prompt}>{t("scanQrPrompt")}</Text>
      )}
      <TextButton label={t("scanQrCancel")} onPress={onCancel} />
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    box: { gap: 12 },
    camera: {
      height: 260,
      borderRadius: 12,
      overflow: "hidden",
      backgroundColor: colors.scanner,
    },
    prompt: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    problem: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "500",
      color: colors.danger,
    },
  }),
);
