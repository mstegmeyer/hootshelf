import * as SecureStore from "expo-secure-store";
import { useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { createApi } from "../../data/api.ts";
import {
  copyOwnerIn,
  createSessionStore,
  type Session as StoredSession,
} from "../../data/session-store.ts";
import { wipe } from "../../data/sync.ts";
import { databaseIsNew, localDb } from "../../local-db.ts";
import { clearThumbnails } from "../books/thumbnails.ts";
import type { User } from "../connect/server.ts";
import { clearDownloads } from "../downloads/files.ts";
import { cancelLoanReminders } from "../loans/reminders.ts";
import { clearExports } from "../marks/export-marks.ts";

export type { User };

export type Session = StoredSession<User>;

// One keychain item, so that every change is written at once.
const key = "session";

// Readable while the iPhone is locked, so that the car can start the app.
const save = (value: string) =>
  SecureStore.setItem(key, value, {
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK,
  });

const store = createSessionStore<User>({
  read: () => {
    const stored = SecureStore.getItem(key);
    // An item saved by 0.7.0 or earlier is readable only while the iPhone is
    // unlocked until it is saved again.
    if (stored !== null && process.env.EXPO_OS === "ios") save(stored);
    return stored;
  },
  forgetStored: databaseIsNew
    ? () => void SecureStore.deleteItemAsync(key).catch(() => {})
    : undefined,
  save: (next) => save(JSON.stringify(next)),
  emptyCopy: () => {
    wipe(localDb);
    clearThumbnails();
    clearDownloads();
    clearExports();
    void cancelLoanReminders();
  },
  owner: copyOwnerIn(localDb),
});

// A session that could not be read when the car started the app is read once
// the app is opened on the unlocked phone.
AppState.addEventListener("change", (state) => {
  if (state === "active") store.load();
});

export const getSession = store.get;

export const isSignedIn = (s: Session) =>
  s.server !== null && s.token !== null && s.user !== null;

export function useSession() {
  return useSyncExternalStore(store.subscribe, store.get);
}

/**
 * Whether signing in as `user` on `server` empties the phone's copy: it is
 * kept when the same person signs in again on the same server after their
 * session expired.
 */
export const replacesCopy = store.replacesCopy;

export const signedIn = store.signedIn;

/**
 * Updates the server origin while keeping the session and the phone's local
 * copy. Only call after verifying the new address belongs to the same server.
 */
export const changeServer = store.changeServer;

/** The server no longer accepts the token. */
export const sessionExpired = store.expired;

/**
 * Calls `listener` whenever the session changes; returns the unsubscribe.
 */
export const onSessionChange = store.subscribe;

/**
 * Calls `listener` whenever the phone's copy is about to be emptied: when the
 * person signs out, and when someone else (or the same person on another
 * server) signs in. Everything that holds the person's state lets go here,
 * before the copy is emptied, without writing to it.
 */
export const onSessionReset = store.onReset;

/**
 * Ends a session on the server when it can be reached; the phone does not
 * wait for it.
 */
export function endServerSession(server: string, token: string) {
  createApi(server, token)
    .session.$delete()
    .catch(() => {});
}

export function signOut() {
  const { server, token } = store.get();
  store.signOut();
  if (server !== null && token !== null) endServerSession(server, token);
}
