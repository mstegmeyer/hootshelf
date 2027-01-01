import { useQuery } from "@tanstack/react-query";
import Constants from "expo-constants";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Clipboard, Linking, StyleSheet, View } from "react-native";
import { checkServer } from "../connect/server.ts";
import { useSession } from "../session/session.ts";
import { useAnnounce } from "../shell/announce.tsx";
import { RowButton } from "../shell/form-controls.tsx";
import { useSyncState } from "../sync/refresh.ts";
import { InfoRow, Lines, LinkRow, Note } from "./rows.tsx";

/** What runs where, and what is there to read about it. */
export function AboutTab() {
  const { t } = useTranslation(["you", "server", "support", "sync"]);
  const server = useSession().server ?? "";
  const { update } = useSyncState();
  const check = useQuery({
    queryKey: ["server-version", server],
    queryFn: () => checkServer(server),
  });
  const appVersion = Constants.expoConfig?.version ?? "–";
  const serverVersion = check.data?.found ? check.data.version : null;

  return (
    <>
      <Lines>
        <InfoRow
          icon="server.rack"
          title={server.replace(/^https?:\/\//, "")}
          hint={
            serverVersion
              ? t("about.versions", {
                  server: serverVersion,
                  app: appVersion,
                })
              : t("about.appVersion", { app: appVersion })
          }
        >
          <CopyButton text={server} />
        </InfoRow>
        {update && (
          <InfoRow
            icon="arrow.down.circle"
            title={t(
              update === "app"
                ? "sync:status.updateApp"
                : "sync:status.updateServer",
            )}
            hint={t(
              update === "app"
                ? "sync:status.updateAppHint"
                : "sync:status.updateServerHint",
            )}
          />
        )}
        <LinkRow
          icon="pencil"
          title={t("about.address")}
          hint={t("about.addressHint")}
          onPress={() => router.push("/you/address")}
        />
        <LinkRow
          icon="heart"
          title={t("support:menu")}
          onPress={() => router.push("/you/support")}
        />
        <LinkRow
          icon="shippingbox"
          title={t("about.openSource")}
          onPress={() => router.push("/you/open-source")}
        />
        <LinkRow
          icon="hand.raised"
          title={t("privacyPolicy.title")}
          leads="browser"
          onPress={() => void Linking.openURL(t("privacyPolicy.url"))}
        />
      </Lines>
      <Note>{t("about.inBrowser")}</Note>
    </>
  );
}

function CopyButton({ text }: { text: string }) {
  const { t } = useTranslation("you");
  const [isCopied, setIsCopied] = useState(false);
  useAnnounce(isCopied && t("about.copied"));
  useEffect(() => {
    if (!isCopied) return;
    const timer = setTimeout(() => setIsCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [isCopied]);

  return (
    <View style={styles.copy}>
      <RowButton
        label={isCopied ? t("about.copied") : t("about.copy")}
        onPress={() => {
          // Deprecated, but in every build; a package would need a native one.
          Clipboard.setString(text);
          setIsCopied(true);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // Wide enough for either word, so that the row keeps still.
  copy: { minWidth: 96 },
});
