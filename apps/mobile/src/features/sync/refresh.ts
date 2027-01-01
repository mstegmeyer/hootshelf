import { addNetworkStateListener } from "expo-network";
import { t } from "i18next";
import { useEffect, useState, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { fetchMarks } from "../../data/marks.ts";
import { syncPlayerSettings } from "../../data/player-settings.ts";
import { syncPositions } from "../../data/positions.ts";
import { hasLoaded } from "../../data/pull.ts";
import { firstWaiting } from "../../data/queue-send.ts";
import { retryDelayMs } from "../../data/retry.ts";
import { type SyncState, sync, syncState } from "../../data/sync.ts";
import { subscribe as subscribeToData } from "../../data/version.ts";
import { localDb } from "../../local-db.ts";
import { useLocalData } from "../../use-local-data.ts";
import { downloadThumbnails } from "../books/thumbnails.ts";
import { downloadAutomatically } from "../downloads/downloads.ts";
import { prepareDownloads } from "../downloads/files.ts";
import { keepLinesOfDownloads } from "../downloads/kept-lines.ts";
import { getSession, sessionExpired } from "../session/session.ts";
import { showSnackbar } from "../shell/snackbar.tsx";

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
    next.buyLink === found.buyLink &&
    next.wishlistSharing === found.wishlistSharing &&
    next.wishlistLinks === found.wishlistLinks &&
    next.format === found.format &&
    next.marks === found.marks &&
    next.wantOrder === found.wantOrder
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

// How many refreshes are in progress, so that a screen with nothing to show
// yet can tell "still loading" from "could not load".
// Before the first one has ended, the screens count as waiting for it: the
// app starts it right after the first render.
let running = 0;
let firstEnded = false;

function runningChanged(by: number) {
  running += by;
  if (by < 0) firstEnded = true;
  for (const listener of listeners) listener();
}

/** Whether the library has been loaded, is loading, or could not be loaded. */
export type LoadState = "loaded" | "loading" | "failed";

/**
 * Whether the phone's copy was ever filled by a pull. Until then an empty
 * library says nothing: the copy may just have been rebuilt by an update.
 */
export function useLoadState(): LoadState {
  const loaded = useLocalData(hasLoaded);
  const busy = useSyncExternalStore(
    subscribe,
    () => running > 0 || !firstEnded,
  );
  if (loaded) return "loaded";
  return busy ? "loading" : "failed";
}

/** Whether a refresh is in progress. */
export function useRefreshing() {
  return useSyncExternalStore(subscribe, () => running > 0);
}

/** How long a pull to refresh waits for the positions once the copy is up to date. */
const positionsWaitMs = 10_000;

/**
 * Sends the changes that are waiting and brings the phone's copy up to date;
 * resolves to whether it is. Everything that starts a sync calls this. A call
 * while a run is in progress waits for one further run that starts when that
 * run ends, so that a change made just before the call is sent; calls during
 * the same run share it.
 */
export function refresh(options: { waitForPositions?: boolean } = {}) {
  runningChanged(1);
  return run(options).finally(() => runningChanged(-1));
}

const waitingForCopy = new Set<() => void>();

/**
 * Refreshes and resolves once the phone's copy is up to date. While the server
 * is out of reach, a later refresh brings that about.
 */
export async function refreshCopy() {
  if (await refresh()) return;
  await new Promise<void>((resolve) => waitingForCopy.add(resolve));
}

function tellBooksStay(titles: (string | undefined)[]) {
  const [title] = titles;
  showSnackbar({
    message:
      titles.length === 1 && title
        ? t("remove.stays", { ns: "books", title })
        : t("remove.staysMany", { ns: "books", count: titles.length }),
  });
}

async function run({
  waitForPositions = false,
}: {
  /** Wait a little for the reading positions too; a save does not. */
  waitForPositions?: boolean;
} = {}): Promise<boolean> {
  const { server, token, user } = getSession();
  if (server === null || token === null || user === null) return false;
  const result = await sync(localDb, {
    baseUrl: server,
    token,
    userId: user.id,
    onBooksStay: tellBooksStay,
  });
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
  const pulled = result.status === "synced" || result.status === "held";
  if (pulled) {
    for (const resolve of waitingForCopy) resolve();
    waitingForCopy.clear();
  }
  if (
    pulled &&
    getSession().server === server &&
    getSession().token === token
  ) {
    downloadThumbnails(
      server,
      token,
      () => getSession().server === server && getSession().token === token,
    );
    fetchMarks(localDb, { baseUrl: server, token }).catch(() => {});
    void syncPlayerSettings(localDb, { baseUrl: server, token });
    // Positions decide which file of a book the automatic pass fetches.
    const positions = syncPositions(localDb, { baseUrl: server, token })
      .then(() => {
        const current = getSession();
        if (
          current.server === server &&
          current.token === token &&
          current.user !== null
        ) {
          downloadAutomatically(current.user.id);
          void keepLinesOfDownloads();
        }
      })
      .catch(() => {});
    if (!waitForPositions) return true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      positions,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, positionsWaitMs);
      }),
    ]);
    clearTimeout(timer);
  }
  return pulled;
}

/**
 * Asks the server once when a page opens while it is away: nothing else may
 * find out that it is back, and what the page offers waits for it.
 */
export function useAskWhenAway() {
  useEffect(() => {
    if (found.offline) refresh();
  }, []);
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

/**
 * Refreshes when the signed-in app starts, whenever it comes back to the
 * foreground and when the connection returns. While changes wait, a timer in
 * the foreground retries them: a network does not mean a reachable server.
 */
export function useRefreshTriggers() {
  useEffect(() => {
    const userId = getSession().user?.id;
    if (userId) prepareDownloads(userId);
    refresh();

    let timer: ReturnType<typeof setTimeout> | undefined;
    // One timer at most, and none while a run is in progress: the run's end
    // arms the next one.
    const arm = () => {
      clearTimeout(timer);
      timer = undefined;
      if (AppState.currentState !== "active" || running > 0) return;
      const delay = retryDelayMs(firstWaiting(localDb), Date.now());
      if (delay !== null) timer = setTimeout(() => refresh(), delay);
    };
    const unsubscribers = [subscribeToData(arm), subscribe(arm)];
    arm();

    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
      else arm();
    });
    const network = addNetworkStateListener((state) => {
      if (state.isConnected) refresh();
    });
    return () => {
      clearTimeout(timer);
      for (const unsubscribe of unsubscribers) unsubscribe();
      appState.remove();
      network.remove();
    };
  }, []);
}
