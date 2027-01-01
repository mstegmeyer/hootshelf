import { actionTimes } from "@hootshelf/core";
import { setStringAsync } from "expo-clipboard";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Share, StyleSheet, useWindowDimensions, View } from "react-native";
import { announce } from "./announce.tsx";
import { PrimaryButton, SecondaryButton } from "./form-controls.tsx";
import { largeTextScale } from "./layout.ts";

/** "Send" for the system's share sheet, and "Copy" beside it. */
export function SendAndCopy({
  message,
  copied,
  primary = true,
}: {
  /** What is sent. */
  message: string;
  /** What is copied. */
  copied: string;
  primary?: boolean;
}) {
  const { t } = useTranslation("common");
  const stacked = useWindowDimensions().fontScale > largeTextScale;
  const [isCopied, setIsCopied] = useState(false);
  useEffect(() => {
    if (!isCopied) return;
    const timer = setTimeout(() => setIsCopied(false), actionTimes.done);
    return () => clearTimeout(timer);
  }, [isCopied]);
  const SendButton = primary ? PrimaryButton : SecondaryButton;
  const side = stacked ? undefined : styles.side;
  return (
    <View style={stacked ? styles.column : styles.row}>
      <View style={side}>
        <SendButton
          label={t("action.send")}
          onPress={() => void Share.share({ message }).catch(() => {})}
        />
      </View>
      <View style={side}>
        <SecondaryButton
          label={isCopied ? t("action.copied") : t("action.copy")}
          onPress={() =>
            void setStringAsync(copied).then(() => {
              setIsCopied(true);
              announce(t("action.copied"));
            })
          }
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 8 },
  column: { gap: 8 },
  side: { flex: 1 },
});
