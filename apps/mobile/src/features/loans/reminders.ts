import { fromIsoDate, todayIso } from "@hootshelf/core";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import {
  chooseLoanReminders,
  type DueLoan,
  loanRemindersChoice,
  upcomingDueLoans,
} from "../../data/loan-reminders.ts";
import i18n from "../../i18n.ts";
import { localDb } from "../../local-db.ts";
import { useLocalData } from "../../use-local-data.ts";

// A notification at this hour of the due day, in the phone's time zone.
const hour = 9;
const prefix = "loan-due-";
const channelId = "loans";

// Shown also while the app is open, as a reminder the person asked for.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

let pending = Promise.resolve();

/**
 * Android's channel for the reminders, named in the current language. Android
 * 13 and later ask for the permission only once the app has a channel.
 */
async function ensureChannel() {
  if (process.env.EXPO_OS !== "android") return;
  await Notifications.setNotificationChannelAsync(channelId, {
    name: i18n.t("loans:dueReminders.title"),
    importance: Notifications.AndroidImportance.DEFAULT,
  });
}

/** Takes back every loan reminder this phone has waiting. */
export function cancelLoanReminders() {
  pending = pending.then(cancelAll).catch(() => undefined);
  return pending;
}

async function cancelAll() {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((n) => n.identifier.startsWith(prefix))
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
}

/**
 * Replaces the waiting reminders with one per loan due from today on, while
 * the reminders are on and the system lets the app notify. Runs one at a
 * time, so that a quick second change does not cancel the first's.
 */
function scheduleReminders(loans: DueLoan[], on: boolean) {
  pending = pending
    .then(async () => {
      await cancelAll();
      if (!on || !(await Notifications.getPermissionsAsync()).granted) return;
      const t = i18n.getFixedT(null, "loans");
      await ensureChannel();
      const now = Date.now();
      for (const loan of loans) {
        const at = fromIsoDate(loan.dueOn);
        at.setHours(hour, 0, 0, 0);
        if (at.getTime() <= now) continue;
        await Notifications.scheduleNotificationAsync({
          identifier: `${prefix}${loan.id}`,
          content: {
            title: t("dueReminders.title"),
            body: t(`dueReminders.${loan.direction}`, {
              title: loan.title,
              name: loan.contactName,
            }),
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: at,
            channelId,
          },
        });
      }
    })
    .catch(() => undefined);
}

/**
 * Keeps the waiting reminders in step with the loans and the choice, and
 * opens the Loans tab from a reminder. For the tabs layout.
 */
export function useLoanReminders() {
  const { i18n: current } = useTranslation();
  const on = useLocalData(loanRemindersChoice) === "on";
  const loans = useLocalData((db) => upcomingDueLoans(db, todayIso()));
  const key = JSON.stringify(loans);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for the loans, and the language for the texts
  useEffect(() => {
    scheduleReminders(loans, on);
  }, [key, on, current.language]);

  const response = Notifications.useLastNotificationResponse();
  useEffect(() => {
    const id = response?.notification.request.identifier;
    if (id?.startsWith(prefix)) {
      router.navigate("/loans");
      Notifications.clearLastNotificationResponse();
    }
  }, [response]);
}

/**
 * Turns the reminders on, asking the system first; off without asking.
 * Returns whether they are on.
 */
export async function setLoanReminders(on: boolean) {
  if (on) await ensureChannel();
  const granted = on && (await Notifications.requestPermissionsAsync()).granted;
  chooseLoanReminders(localDb, granted);
  return granted;
}

/**
 * After a due day was saved: asks once, on a phone where nobody has decided
 * yet, whether to remind of due loans, through the system's question.
 */
export async function offerLoanReminders(dueOn: string | null) {
  if (dueOn === null || loanRemindersChoice(localDb) !== null) return;
  await setLoanReminders(true);
}
