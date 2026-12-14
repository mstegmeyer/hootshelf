import { useEffect, useState, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { syncPositions } from "../../data/positions.ts";
import { type SyncState, sync, syncState } from "../../data/sync.ts";
import { subscribe as subscribeToData } from "../../data/version.ts";
import { localDb } from "../../local-db.ts";
import { downloadThumbnails } from "../books/thumbnails.ts";
import { downloadAutomatically } from "../downloads/downloads.ts";
import { prepareDownloads } from "../downloads/files.ts";
import { getSession, sessionExpired } from "../session/session.ts";

// Read from the copy, so that a relaunch while offline shows what the last
// run found before the first refresh ends. A copy that never synced counts
// the server as reachable, so that nothing waits for it before trying.
let found = syncState(localDb);
const listeners = new Set<() => void>();

function readState() {
  const next = syncState(localDb);
  if (
    next.offline === found.offline &&
    next.update === found.update &&
    next.syncedAt === found.syncedAt &&
    next.buyLink === found.buyLink
  ) {
    return;
  }
  found = next;
  for (const listener of listeners) listener();
}

// Emptying the copy on signing out forgets what the runs found too.
subscribeToData(readState);

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** What the last refreshes found out about the server. */
export function useSyncState(): SyncState {
  return useSyncExternalStore(subscribe, () => found);
}

/** Whether the server answered the last refresh. */
export function useServerReachable() {
  return !useSyncState().offline;
}

/** How long a pull to refresh waits for the positions once the copy is up to date. */
const positionsWaitMs = 10_000;

/**
 * Sends the changes that are waiting and brings the phone's copy up to date.
 * Everything that starts a sync calls this. A call while a run is in progress
 * waits for one further run that starts when that run ends, so that a change
 * made just before the call is sent; calls during the same run share it.
 */
export async function refresh({
  waitForPositions = false,
}: {
  /** Wait a little for the reading positions too; a save does not. */
  waitForPositions?: boolean;
} = {}): Promise<void> {
  const { server, token } = getSession();
  if (server === null || token === null) return;
  const result = await sync(localDb, { baseUrl: server, token });
  readState();
  // A run that outlived signing out or switching server address reports the
  // same; only expire when this session still points at that server and token.
  if (
    result.status === "signed-out" &&
    getSession().server === server &&
    getSession().token === token
  ) {
    sessionExpired();
  }
  if (
    (result.status === "synced" || result.status === "held") &&
    getSession().server === server &&
    getSession().token === token
  ) {
    downloadThumbnails(
      server,
      token,
      () => getSession().server === server && getSession().token === token,
    );
    // Positions decide which file of a book the automatic pass fetches.
    const positions = syncPositions(localDb, { baseUrl: server, token })
      .then(() => {
        const current = getSession();
        if (
          current.server === server &&
          current.token === token &&
          current.user !== null
        ) {
          downloadAutomatically(server, token, current.user.id);
        }
      })
      .catch(() => {});
    if (!waitForPositions) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      positions,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, positionsWaitMs);
      }),
    ]);
    clearTimeout(timer);
  }
}

/** A screen's pull to refresh: whether it runs, and what starts it. */
export function usePullToRefresh() {
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await refresh({ waitForPositions: true });
    } finally {
      setRefreshing(false);
    }
  };
  return { refreshing, onRefresh };
}

/** Refreshes when the signed-in app starts and whenever it comes back to the foreground. */
export function useRefreshTriggers() {
  useEffect(() => {
    prepareDownloads();
    refresh();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => subscription.remove();
  }, []);
}
