import { useTranslation } from "react-i18next";
import { Alert } from "react-native";
import { listRefused, waitingCount } from "../../data/queue.ts";
import { localDb } from "../../local-db.ts";

/** The changes that emptying the phone's copy would lose: waiting or refused. */
export const unsentCount = () =>
  waitingCount(localDb) + listRefused(localDb).length;

/**
 * Asks before `name`'s copy of the library and unsent changes leave the
 * phone; resolves to whether to go ahead.
 */
export function useConfirmSignOut() {
  const { t } = useTranslation(["sync", "common"]);
  return (name: string, unsent: number) =>
    new Promise<boolean>((resolve) => {
      Alert.alert(
        t("signOut.title", { name }),
        unsent > 0
          ? t("signOut.messageUnsent", { count: unsent })
          : t("signOut.message"),
        [
          {
            text: t("common:form.cancel"),
            style: "cancel",
            onPress: () => resolve(false),
          },
          {
            text: t("common:account.signOut"),
            style: "destructive",
            onPress: () => resolve(true),
          },
        ],
      );
    });
}
