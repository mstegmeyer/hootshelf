import { useEffect } from "react";
import { AppState } from "react-native";
import { sync } from "../../data/sync.ts";
import { localDb } from "../../local-db.ts";
import { getSession, sessionExpired } from "../session/session.ts";

/**
 * Sends the changes that are waiting and brings the phone's copy up to date.
 * Everything that starts a sync calls this; concurrent calls share one run.
 */
export async function refresh(): Promise<void> {
  const { server, token } = getSession();
  if (server === null || token === null) return;
  const result = await sync(localDb, { baseUrl: server, token });
  // A run that outlived signing out reports the same; the session is gone then.
  if (result.status === "signed-out" && getSession().token === token) {
    sessionExpired();
  }
}

/** Refreshes when the signed-in app starts and whenever it comes back to the foreground. */
export function useRefreshTriggers() {
  useEffect(() => {
    refresh();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => subscription.remove();
  }, []);
}
