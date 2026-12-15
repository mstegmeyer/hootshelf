import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { colors } from "../../theme.ts";
import { PlatformSymbol } from "../shell/symbol.tsx";
import type { FileDownload } from "./open-buttons.tsx";

const size = 28;
const ringWidth = 2;

/**
 * A file row's leading icon (a phone for an e-book, headphones for an
 * audiobook) carrying where the file stands on this device: a cloud while it
 * is not here, a ring filling while its first download runs, a check once it
 * is here.
 */
export function FileStatusIcon({
  kind,
  download,
}: {
  kind: "ebook" | "audio";
  download: FileDownload;
}) {
  const { t } = useTranslation("downloads");
  const { downloaded, progress } = download;
  const label =
    progress !== null
      ? t("progress", { percent: Math.round(progress * 100) })
      : downloaded
        ? t("downloaded")
        : t("notDownloaded");
  const icon =
    kind === "ebook" ? (
      <View style={styles.phone}>
        <View style={styles.phoneButton} />
      </View>
    ) : (
      <PlatformSymbol name="headphones" size={20} color={colors.inkMuted} />
    );

  return (
    <View accessible accessibilityLabel={label} style={styles.box}>
      {progress !== null && <ProgressRing progress={progress} />}
      <View style={progress !== null && styles.shrunk}>{icon}</View>
      {progress === null && (
        <View style={styles.badge}>
          {downloaded ? (
            <PlatformSymbol
              name="checkmark.circle.fill"
              size={13}
              color={colors.accent}
            />
          ) : (
            <PlatformSymbol name="icloud" size={11} color={colors.control} />
          )}
        </View>
      )}
    </View>
  );
}

/**
 * A ring around the icon, filled clockwise from the top to `progress` (0 to 1).
 * Each half of the box shows a half ring turned so far that only the filled
 * part of that half falls inside it.
 */
function ProgressRing({ progress }: { progress: number }) {
  const turn = Math.min(Math.max(progress, 0), 1) * 360;
  return (
    <View style={StyleSheet.absoluteFill}>
      <View style={[styles.circle, styles.track]} />
      <View style={[styles.half, styles.rightHalf]}>
        <View
          style={[
            styles.circle,
            styles.arc,
            styles.inRight,
            { transform: [{ rotate: `${45 + Math.min(turn, 180) - 180}deg` }] },
          ]}
        />
      </View>
      {turn > 180 && (
        <View style={[styles.half, styles.leftHalf]}>
          <View
            style={[
              styles.circle,
              styles.arc,
              { transform: [{ rotate: `${45 + turn - 180}deg` }] },
            ]}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    width: size,
    height: size,
    alignItems: "center",
    justifyContent: "center",
  },
  shrunk: { transform: [{ scale: 0.72 }] },
  // The outline of a phone, as the web's e-book icon.
  phone: {
    width: 14,
    height: 20,
    borderWidth: 1.75,
    borderRadius: 3,
    borderColor: colors.inkMuted,
    alignItems: "center",
    justifyContent: "flex-end",
    paddingBottom: 2,
  },
  phoneButton: {
    width: 2,
    height: 2,
    borderRadius: 1,
    backgroundColor: colors.inkMuted,
  },
  badge: {
    position: "absolute",
    right: -2,
    bottom: 0,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  circle: {
    position: "absolute",
    top: 0,
    left: 0,
    width: size,
    height: size,
    borderRadius: size / 2,
    borderWidth: ringWidth,
  },
  track: { borderColor: colors.border },
  // Top and right borders turned by 45° cover the right half of the circle.
  arc: {
    borderTopColor: colors.accent,
    borderRightColor: colors.accent,
    borderBottomColor: "transparent",
    borderLeftColor: "transparent",
  },
  half: {
    position: "absolute",
    top: 0,
    width: size / 2,
    height: size,
    overflow: "hidden",
  },
  rightHalf: { left: size / 2 },
  leftHalf: { left: 0 },
  inRight: { left: -size / 2 },
});
