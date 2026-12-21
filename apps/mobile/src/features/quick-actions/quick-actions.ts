import { type NativeModuleType, requireOptionalNativeModule } from "expo";
import { type Href, router } from "expo-router";
import { useEffect } from "react";
import {
  buildQuickActions,
  type QuickActionItem,
  quickActionHref,
  quickActionTargets,
  sameQuickActions,
} from "../../data/quick-actions.ts";
import { subscribe } from "../../data/version.ts";
import i18n from "../../i18n.ts";
import { localDb } from "../../local-db.ts";
import { getSession, isSignedIn, onSessionChange } from "../session/session.ts";

type QuickActionsModule = NativeModuleType<{
  action(event: { url: string }): void;
}> & {
  takeInitialUrl(): string | null;
  setItems(items: QuickActionItem[]): Promise<void>;
};

// Looked up per call so a build without the native module still starts.
const native = () =>
  requireOptionalNativeModule<QuickActionsModule>("QuickActions");

let lastItems: QuickActionItem[] | null = null;

/**
 * Updates the home-screen quick actions from the local copy. When signed out,
 * removes the dynamic items and leaves only "Scan a book".
 */
export function syncQuickActions(): void {
  const session = getSession();
  const signedIn = isSignedIn(session);
  const targets = signedIn
    ? quickActionTargets(localDb, session.user?.id ?? "")
    : null;
  const items = buildQuickActions(targets, {
    scan: i18n.t("shortcuts:scan"),
    continueListening: i18n.t("shortcuts:continueListening"),
    continueReading: i18n.t("shortcuts:continueReading"),
  });
  if (lastItems && sameQuickActions(lastItems, items)) return;
  lastItems = items;
  void native()
    ?.setItems(items)
    .catch(() => {});
}

// Keep shortcuts in step with sign-in, sign-out and library/download changes.
onSessionChange(syncQuickActions);
subscribe(syncQuickActions);

/**
 * Keeps the home-screen shortcuts up to date and discards any pending launch
 * shortcut while signed out so signing in later does not jump unexpectedly.
 */
export function useQuickActionsSync(signedIn: boolean): void {
  useEffect(() => {
    syncQuickActions();
    if (signedIn) return;
    const mod = native();
    mod?.takeInitialUrl();
    const sub = mod?.addListener("action", () => {
      // Signed out: open the app normally without routing to a protected screen.
    });
    return () => sub?.remove();
  }, [signedIn]);
}

/**
 * Routes quick-action launches delivered by iOS (`QuickActionsAppDelegate`)
 * through Expo Router. Android delivers `hootshelf://` intents directly to
 * Expo Router via Linking.
 */
export function useQuickActionNavigation(): void {
  useEffect(() => {
    const mod = native();
    if (!mod) return;
    const open = (url: string) => {
      const href = quickActionHref(url);
      if (href) router.navigate(href as Href);
    };
    const initial = mod.takeInitialUrl();
    if (initial) open(initial);
    const sub = mod.addListener("action", ({ url }) => open(url));
    return () => sub.remove();
  }, []);
}
