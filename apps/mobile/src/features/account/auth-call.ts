import { getSession, signedIn } from "../session/session.ts";

/**
 * Stores what the session now says about the person. The same person on the
 * same server keeps the phone's copy.
 */
export function updateSession(change: { name?: string; token?: string }) {
  const { server, token, user } = getSession();
  if (server === null || token === null || user === null) return;
  signedIn(server, change.token ?? token, {
    ...user,
    name: change.name ?? user.name,
  });
}
