import { todayIso } from "@hootshelf/core";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { useEffect, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { AppState, Linking } from "react-native";
import {
  chooseLoanReminders,
  type DueLoan,
  loanRemindersChoice,
  type NotificationAccess,
  reminderAt,
  remindersState,
  upcomingDueLoans,
} from "../../data/loan-reminders.ts";
import i18n from "../../i18n.ts";
import { localDb } from "../../local-db.ts";
import { useLocalData } from "../../use-local-data.ts";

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

let access: NotificationAccess | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function setAccess(found: { granted: boolean; canAskAgain: boolean }) {
  access = found.granted
    ? "granted"
    : found.canAskAgain
      ? "askable"
      : "blocked";
  for (const listener of listeners) listener();
}

const readAccess = async () =>
  setAccess(await Notifications.getPermissionsAsync());

/** Whether this phone reminds of due loans; null while nobody has decided. */
export function useRemindersState() {
  const choice = useLocalData(loanRemindersChoice);
  const allowed = useSyncExternalStore(subscribe, () => access);
  return remindersState(choice, allowed);
}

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
        const at = reminderAt(loan.dueOn);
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
  const on = useRemindersState() === "on";
  useEffect(() => {
    void readAccess();
    // The system's settings may have changed it meanwhile.
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void readAccess();
    });
    return () => subscription.remove();
  }, []);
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
      // Not `navigate`, which would put a second set of tabs over an open sheet.
      router.dismissTo("/people");
      Notifications.clearLastNotificationResponse();
    }
  }, [response]);
}

/** Turns the reminders on, asking the system first; off without asking. */
export async function setLoanReminders(on: boolean) {
  if (!on) {
    chooseLoanReminders(localDb, false);
    return;
  }
  await ensureChannel();
  const answer = await Notifications.requestPermissionsAsync();
  chooseLoanReminders(localDb, answer.granted);
  setAccess(answer);
}

/**
 * For notifications the system blocks: opens its settings. The reminders are
 * on as soon as the person allows notifications there.
 */
export function allowInSettings() {
  chooseLoanReminders(localDb, true);
  void Linking.openSettings();
}

/**
 * After a due day was saved: asks once, on a phone where nobody has decided
 * yet, whether to remind of due loans, through the system's question.
 */
export async function offerLoanReminders(dueOn: string | null) {
  if (dueOn === null || loanRemindersChoice(localDb) !== null) return;
  await setLoanReminders(true);
}
