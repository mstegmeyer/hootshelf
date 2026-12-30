// The session's rules, apart from the keychain and the files that hold the
// phone's copy, so that they run on Node.

import { eq } from "drizzle-orm";
import { type LocalDb, meta } from "./schema.ts";

export type Session<U extends { id: string }> = {
  /** The server's origin; it stays after signing out. */
  server: string | null;
  token: string | null;
  /** Whose library the phone's copy holds; it stays when the session expires. */
  user: U | null;
};

/** Whose copy the local database holds, kept in `meta` across device backups. */
export type CopyOwner = {
  server: string;
  userId: string;
};

const ownerKey = "owner";

/** Whose copy the database holds, or null when none is recorded or it cannot be read. */
export function readCopyOwner(db: LocalDb): CopyOwner | null {
  const stored = db
    .select({ value: meta.value })
    .from(meta)
    .where(eq(meta.key, ownerKey))
    .get();
  if (!stored?.value) return null;
  try {
    const value: unknown = JSON.parse(stored.value);
    if (typeof value !== "object" || value === null) return null;
    const { server, userId } = value as Record<string, unknown>;
    if (typeof server !== "string" || typeof userId !== "string") return null;
    return { server, userId };
  } catch {
    return null;
  }
}

/** Records whose copy the database holds in `meta`. */
export function writeCopyOwner(db: LocalDb, owner: CopyOwner) {
  const value = JSON.stringify({ server: owner.server, userId: owner.userId });
  db.insert(meta)
    .values({ key: ownerKey, value })
    .onConflictDoUpdate({ target: meta.key, set: { value } })
    .run();
}

/** Reads and writes the copy's owner in `meta` for `createSessionStore`. */
export const copyOwnerIn = (db: LocalDb) => ({
  get: () => readCopyOwner(db),
  set: (owner: CopyOwner) => writeCopyOwner(db, owner),
});

const isText = (value: unknown) => value === null || typeof value === "string";

/** The stored session, or none when there is none or it cannot be read. */
export function parseSession<U extends { id: string }>(
  stored: string | null,
): Session<U> {
  const none = { server: null, token: null, user: null };
  if (stored === null) return none;
  try {
    const value: unknown = JSON.parse(stored);
    if (typeof value !== "object" || value === null) return none;
    const { server, token, user } = value as Record<string, unknown>;
    const userOk =
      user === null ||
      (typeof user === "object" &&
        typeof (user as { id?: unknown }).id === "string");
    if (!isText(server) || !isText(token) || !userOk) return none;
    return {
      server: server as string | null,
      token: token as string | null,
      user: user as U | null,
    };
  } catch {
    return none;
  }
}

export type SessionStore<U extends { id: string }> = ReturnType<
  typeof createSessionStore<U>
>;

/**
 * Holds the session. Whenever the phone's copy is emptied (signing out, or
 * signing in as someone else or on another server), everything registered
 * with `onReset` lets go of the person before it is: an open player or
 * reader must not write the old person's place into the new copy.
 */
export function createSessionStore<U extends { id: string }>(options: {
  /** The stored session's text; throws while it cannot be read. */
  read: () => string | null;
  /**
   * Deletes the stored session without reading it. Given when the database was
   * just created: the session is then from an earlier install, as iOS keeps
   * the keychain when an app is removed.
   */
  forgetStored?: () => void;
  /** Keeps the session, such as in the keychain. */
  save: (session: Session<U>) => void;
  /** Empties the phone's copy of the library and its files. */
  emptyCopy: () => void;
  /**
   * Whose copy the database holds, kept in `meta` so it survives a device
   * backup that does not restore the keychain.
   */
  owner?: {
    get: () => CopyOwner | null;
    set: (owner: CopyOwner) => void;
  };
}) {
  let session = parseSession<U>(null);
  let loaded = false;
  const listeners = new Set<() => void>();
  const resetListeners = new Set<() => void>();

  /**
   * Reads the stored session unless that has already worked. One that cannot
   * be read is not a signed-out one: the copy stays, and the next call tries
   * again.
   */
  function load() {
    if (loaded) return;
    let stored: string | null;
    try {
      stored = options.read();
    } catch {
      return;
    }
    loaded = true;
    session = parseSession<U>(stored);
    // Backfill `meta` for a phone that signed in before the owner was stored there.
    if (
      options.owner &&
      session.server !== null &&
      session.user !== null &&
      options.owner.get() === null
    ) {
      options.owner.set({ server: session.server, userId: session.user.id });
    }
    for (const listener of listeners) listener();
  }
  // At once: a read fails while the phone is locked, and by the next launch
  // the database would no longer be new.
  if (options.forgetStored) {
    loaded = true;
    options.forgetStored();
  }
  load();

  function update(next: Session<U>) {
    session = next;
    options.save(next);
    for (const listener of listeners) listener();
  }

  function reset() {
    for (const listener of resetListeners) listener();
    options.emptyCopy();
  }

  /**
   * Whether signing in as `user` on `server` empties the phone's copy: it is
   * kept when the same person signs in again on the same server after their
   * session expired, and emptied when either the session or `meta` names
   * someone else or another server.
   */
  function replacesCopy(server: string, user: U) {
    const previous = session.user;
    if (
      previous !== null &&
      (previous.id !== user.id || session.server !== server)
    ) {
      return true;
    }
    const dbOwner = options.owner?.get() ?? null;
    return (
      dbOwner !== null &&
      (dbOwner.userId !== user.id || dbOwner.server !== server)
    );
  }

  return {
    get: () => session,
    load,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** Calls `listener` before the phone's copy is emptied; returns the unsubscribe. */
    onReset(listener: () => void) {
      resetListeners.add(listener);
      return () => {
        resetListeners.delete(listener);
      };
    },
    replacesCopy,
    signedIn(server: string, token: string, user: U) {
      if (replacesCopy(server, user)) reset();
      options.owner?.set({ server, userId: user.id });
      update({ server, token, user });
    },
    /** Updates the server origin while keeping the session and the copy. */
    changeServer(server: string) {
      const { token, user } = session;
      if (session.server === null || token === null || user === null) return;
      if (session.server === server) return;
      options.owner?.set({ server, userId: user.id });
      update({ ...session, server });
    },
    /** The server no longer accepts the token. */
    expired() {
      update({ ...session, token: null });
    },
    signOut() {
      reset();
      update({ server: session.server, token: null, user: null });
    },
  };
}
