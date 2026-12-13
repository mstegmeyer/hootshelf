// The session's rules, apart from the keychain and the files that hold the
// phone's copy, so that they run on Node.

export type Session<U extends { id: string }> = {
  /** The server's origin; it stays after signing out. */
  server: string | null;
  token: string | null;
  /** Whose library the phone's copy holds; it stays when the session expires. */
  user: U | null;
};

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
  stored: Session<U>;
  /** Keeps the session, such as in the keychain. */
  save: (session: Session<U>) => void;
  /** Empties the phone's copy of the library and its files. */
  emptyCopy: () => void;
}) {
  let session = options.stored;
  const listeners = new Set<() => void>();
  const resetListeners = new Set<() => void>();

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
   * session expired.
   */
  function replacesCopy(server: string, user: U) {
    const previous = session.user;
    return (
      previous !== null &&
      (previous.id !== user.id || session.server !== server)
    );
  }

  return {
    get: () => session,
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
      update({ server, token, user });
    },
    /** Updates the server origin while keeping the session and the copy. */
    changeServer(server: string) {
      const { token, user } = session;
      if (session.server === null || token === null || user === null) return;
      if (session.server === server) return;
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
