import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useErrorMessage } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import {
  hasUnsent,
  unsent,
  useConfirmSignOut,
} from "../session/confirm-sign-out.ts";
import { signOut, useSession } from "../session/session.ts";
import { useAnnounce } from "../shell/announce.tsx";
import { feel } from "../shell/feel.ts";
import { Field, useTakesLong } from "../shell/form-controls.tsx";
import { Ring } from "../shell/ring.tsx";
import { RefusalText } from "../shell/sheet.tsx";
import { useServerReachable } from "../sync/refresh.ts";
import { nameSaver } from "./name-saver.ts";
import { Lines, LinkRow, Note } from "./rows.tsx";

/** Who you are on the server: your name, your password, and signing out. */
export function YouTab() {
  const { t } = useTranslation(["you", "account"]);
  return (
    <>
      <NameField />
      <Lines>
        <LinkRow
          icon="lock"
          title={t("account:passwordTitle")}
          hint={t("passwordHint")}
          onPress={() => router.push("/you/password")}
        />
        <SignOutRow />
      </Lines>
      <Note>{t("followsPhone")}</Note>
    </>
  );
}

function NameField() {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["you", "common"]);
  const errorMessage = useErrorMessage();
  const reachable = useServerReachable();
  const name = useSession().user?.name ?? "";
  const { phase, typed, error } = useSyncExternalStore(
    nameSaver.subscribe,
    nameSaver.view,
  );
  const takesLong = useTakesLong(phase === "saving");
  const isSaved = phase === "saved";
  useAnnounce(isSaved && t("saved"));
  useFocusEffect(useCallback(() => nameSaver.look(), []));
  useEffect(() => {
    if (phase === "saved") feel("done");
    if (phase === "failed") feel("failed");
  }, [phase]);

  return (
    <View style={styles.name}>
      <Field
        label={t("common:form.name")}
        value={typed ?? name}
        onChangeText={nameSaver.type}
        onBlur={() => void nameSaver.save()}
        onSubmitEditing={() => void nameSaver.save()}
        returnKeyType="done"
        maxLength={100}
        autoComplete="name"
        disabled={!reachable}
      />
      {/* Beside the label, so that nothing moves when it comes and goes. */}
      <View style={styles.state} pointerEvents="none">
        {(takesLong || isSaved) && (
          <Ring
            phase={isSaved ? "done" : "working"}
            color={isSaved ? colors.accent : colors.inkMuted}
          />
        )}
        {isSaved && <Text style={styles.saved}>{t("saved")}</Text>}
      </View>
      <RefusalText
        message={
          phase === "empty"
            ? t("nameEmpty")
            : error
              ? errorMessage(error)
              : null
        }
      />
      {!reachable && <NeedsServerHint />}
    </View>
  );
}

function SignOutRow() {
  const { t } = useTranslation("common");
  const { user } = useSession();
  const confirmSignOut = useConfirmSignOut();
  // Until the answers to held deletions and to the name are there.
  const [isSending, setIsSending] = useState(false);

  const askToSignOut = async () => {
    if (!user) return;
    setIsSending(true);
    const [lost] = await Promise.all([unsent(), nameSaver.save()]).finally(() =>
      setIsSending(false),
    );
    // A name that could not be sent is one more change that would be lost.
    const all = nameSaver.isUnsent()
      ? { ...lost, changes: lost.changes + 1 }
      : lost;
    if (!hasUnsent(all) || (await confirmSignOut(user.name, all))) signOut();
  };

  return (
    <LinkRow
      icon="rectangle.portrait.and.arrow.right"
      title={t("account.signOut")}
      leads="nowhere"
      danger
      busy={isSending}
      onPress={() => void askToSignOut()}
    />
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    name: { gap: 8, paddingBottom: 14 },
    state: {
      position: "absolute",
      top: 0,
      right: 0,
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    saved: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: "600",
      color: colors.accent,
    },
  }),
);
