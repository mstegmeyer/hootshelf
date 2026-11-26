import { ApiError, Unreachable } from "../server/call.ts";
import { getSession, signedIn } from "../session/session.ts";
import { refresh } from "../sync/refresh.ts";

/**
 * Posts to one of Better Auth's own routes as the signed-in user, with the
 * bearer token and no cookies. Throws `ApiError` with Better Auth's error
 * code, and `Unreachable` when no answer comes. Returns the token the server
 * sent back when it replaced the session.
 */
export async function postAuth(path: string, body: unknown) {
  const { server, token } = getSession();
  if (server === null || token === null) throw new Unreachable();
  let res: Response;
  try {
    res = await fetch(`${server}/api/auth/${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      credentials: "omit",
    });
  } catch {
    refresh();
    throw new Unreachable();
  }
  if (!res.ok) {
    if (res.status === 401) refresh();
    const failure = (await res.json().catch(() => null)) as {
      code?: string;
      message?: string;
    } | null;
    throw new ApiError(
      res.status,
      failure?.code ?? "internal",
      failure?.message ?? String(res.status),
      {},
    );
  }
  return res.headers.get("set-auth-token");
}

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
