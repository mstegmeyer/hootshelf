import * as SecureStore from "expo-secure-store";
import { useSyncExternalStore } from "react";
import { wipe } from "../../data/sync.ts";
import { localDb } from "../../local-db.ts";
import { clearThumbnails } from "../books/thumbnails.ts";
import type { User } from "../connect/server.ts";
import { clearDownloads } from "../downloads/files.ts";

export type { User };

export type Session = {
  /** The server's origin; it stays after signing out. */
  server: string | null;
  token: string | null;
  /** Whose library the phone's copy holds; it stays when the session expires. */
  user: User | null;
};

// One keychain item, so that every change is written at once.
const key = "session";

const stored = SecureStore.getItem(key);
let session: Session = stored
  ? (JSON.parse(stored) as Session)
  : { server: null, token: null, user: null };
const listeners = new Set<() => void>();

function update(next: Session) {
  session = next;
  SecureStore.setItem(key, JSON.stringify(next));
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const getSession = () => session;

export const isSignedIn = (s: Session) =>
  s.server !== null && s.token !== null && s.user !== null;

export function useSession() {
  return useSyncExternalStore(subscribe, getSession);
}

/**
 * Whether signing in as `user` on `server` empties the phone's copy: it is
 * kept when the same person signs in again on the same server after their
 * session expired.
 */
export function replacesCopy(server: string, user: User) {
  const previous = session.user;
  return (
    previous !== null && (previous.id !== user.id || session.server !== server)
  );
}

export function signedIn(server: string, token: string, user: User) {
  if (replacesCopy(server, user)) {
    wipe(localDb);
    clearThumbnails();
    clearDownloads();
  }
  update({ server, token, user });
}

/**
 * Updates the server origin while keeping the session and the phone's local
 * copy. Only call after verifying the new address belongs to the same server.
 */
export function changeServer(server: string) {
  if (!isSignedIn(session) || session.server === server) return;
  update({ ...session, server });
}

/** The server no longer accepts the token. */
export function sessionExpired() {
  update({ ...session, token: null });
}

/**
 * Ends a session on the server when it can be reached; the phone does not
 * wait for it.
 */
export function endServerSession(server: string, token: string) {
  fetch(`${server}/api/auth/sign-out`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: "{}",
    credentials: "omit",
  }).catch(() => {});
}

const signOutListeners = new Set<() => void>();

/** Calls `listener` when the person signs out, before the copy is emptied. */
export function onSignOut(listener: () => void) {
  signOutListeners.add(listener);
}

export function signOut() {
  for (const listener of signOutListeners) listener();
  const { server, token } = session;
  if (server !== null && token !== null) endServerSession(server, token);
  wipe(localDb);
  clearThumbnails();
  clearDownloads();
  update({ server, token: null, user: null });
}
