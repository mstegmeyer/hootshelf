import { useTranslation } from "react-i18next";
import { Alert } from "react-native";
import { unsentPositionCount } from "../../data/positions.ts";
import { listRefused, waitingCount } from "../../data/queue-list.ts";
import { listChecks } from "../../data/shelf-check.ts";
import { toAddCount } from "../../data/to-add.ts";
import { localDb } from "../../local-db.ts";
import { flushHeld } from "../sync/held.ts";

/**
 * What emptying the phone's copy would lose: changes waiting or refused
 * (with the reading and listening places not sent yet), the books on the
 * "To add" list, and the open checks of places. Sends the held deletions
 * first, so that one that has to wait for a connection counts.
 */
export async function unsent() {
  await flushHeld();
  return {
    changes:
      waitingCount(localDb) +
      listRefused(localDb).length +
      unsentPositionCount(localDb),
    toAdd: toAddCount(localDb),
    checks: listChecks(localDb).length,
  };
}

export type Unsent = Awaited<ReturnType<typeof unsent>>;

export const hasUnsent = ({ changes, toAdd, checks }: Unsent) =>
  changes + toAdd + checks > 0;

/**
 * Asks before `name`'s copy of the library and what was not sent leave the
 * phone; resolves to whether to go ahead.
 */
export function useConfirmSignOut() {
  const { t } = useTranslation(["sync", "common"]);
  const message = ({ changes, toAdd, checks }: Unsent) => {
    const lost =
      changes > 0 && toAdd > 0
        ? t("signOut.messageUnsentAndToAdd", { changes, toAdd })
        : changes > 0
          ? t("signOut.messageUnsent", { count: changes })
          : toAdd > 0
            ? t("signOut.messageToAdd", { count: toAdd })
            : t("signOut.message");
    return checks > 0
      ? `${lost} ${t("signOut.checks", { count: checks })}`
      : lost;
  };
  return (name: string, lost: Unsent) =>
    new Promise<boolean>((resolve) => {
      Alert.alert(t("signOut.title", { name }), message(lost), [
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
      ]);
    });
}
