import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { themed, useThemed } from "../../use-colors.ts";
import { useSession } from "../session/session.ts";
import { Toolbar } from "../shell/toolbar";
import { useAccountMenu } from "./account-menu.tsx";
import { type LoadState, refresh } from "./refresh.ts";

/**
 * What a tab shows instead of its lists while the phone's copy was never
 * filled: loading, or that the library could not be loaded, with a way to try
 * again. An empty list means something only after a first successful pull.
 */
export function NotLoaded({
  state,
  title,
}: {
  state: Exclude<LoadState, "loaded">;
  title: string;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("sync");
  const server = useSession().server;
  const accountMenu = useAccountMenu();
  const address = (server ?? "").replace(/^https?:\/\//, "");
  return (
    <>
      <Stack.Screen options={{ title }} />
      <Toolbar placement="right">{accountMenu}</Toolbar>
      <View style={styles.content}>
        {state === "loading" ? (
          <>
            <ActivityIndicator />
            <Text style={styles.text}>{t("loading")}</Text>
          </>
        ) : (
          <>
            <Text style={styles.text}>{t("notLoaded", { address })}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => refresh()}
              style={({ pressed }) => [
                styles.button,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.buttonText}>{t("tryAgain")}</Text>
            </Pressable>
          </>
        )}
      </View>
    </>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      gap: 12,
      padding: 24,
    },
    text: {
      fontSize: 15,
      lineHeight: 22,
      color: colors.inkMuted,
      textAlign: "center",
    },
    button: { minHeight: 44, justifyContent: "center", paddingHorizontal: 16 },
    buttonText: { fontSize: 15, fontWeight: "600", color: colors.accent },
    pressed: { opacity: 0.7 },
  }),
);
