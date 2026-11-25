import * as SecureStore from "expo-secure-store";
import { useSyncExternalStore } from "react";
import { wipe } from "../../data/sync.ts";
import { localDb } from "../../local-db.ts";
import { clearThumbnails } from "../books/thumbnails.ts";

export type User = { id: string; name: string; role: string };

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
 * Starts the session. The phone's copy is kept when the same person signs in
 * again on the same server after their session expired, and emptied otherwise.
 */
export function signedIn(server: string, token: string, user: User) {
  const previous = session.user;
  if (
    previous !== null &&
    (previous.id !== user.id || session.server !== server)
  ) {
    wipe(localDb);
    clearThumbnails();
  }
  update({ server, token, user });
}

/** The server no longer accepts the token. */
export function sessionExpired() {
  update({ ...session, token: null });
}

export function signOut() {
  const { server, token } = session;
  if (server !== null && token !== null) {
    // Ends the session on the server too when it can be reached; signing out
    // on the phone does not wait for it.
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
  wipe(localDb);
  clearThumbnails();
  update({ server, token: null, user: null });
}
