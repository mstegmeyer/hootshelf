import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View } from "react-native";
import { listRefused, listStuck } from "../../data/queue-list.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useSession } from "../session/session.ts";
import { PlatformSymbol } from "../shell/symbol.tsx";
import { useSyncState } from "../sync/refresh.ts";
import { Avatar } from "./avatar.tsx";
import { openYou } from "./open-you.ts";

/** Your picture, which opens the settings, marked while something is wrong with the server. */
export function AvatarButton() {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["you", "sync"]);
  const { user } = useSession();
  const { offline } = useSyncState();
  const isSent = useLocalData(
    (db) => listRefused(db).length + listStuck(db).length === 0,
  );
  if (!user) return null;
  const trouble = offline
    ? t("sync:status.offline")
    : isSent
      ? undefined
      : t("sync:status.notSent");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("open", { name: user.name })}
      accessibilityValue={trouble ? { text: trouble } : undefined}
      onPress={() => openYou()}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <Avatar id={user.id} name={user.name} size={38} />
      {trouble && (
        <View style={styles.mark}>
          <PlatformSymbol
            name={offline ? "wifi.slash" : "exclamationmark.circle"}
            size={12}
            color={colors.onAmber}
            contain
          />
        </View>
      )}
    </Pressable>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    button: {
      width: 44,
      height: 44,
      alignItems: "center",
      justifyContent: "center",
    },
    pressed: { opacity: 0.6 },
    mark: {
      position: "absolute",
      right: 0,
      bottom: 0,
      width: 18,
      height: 18,
      borderRadius: 9,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.amber,
    },
  }),
);
