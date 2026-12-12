import type { AppType } from "@hootshelf/server";
import { hc } from "hono/client";
import { syncFormat } from "../../data/pull.ts";
import { addressProblem, serverOrigin } from "../../data/server-address.ts";
import { type DemoInfo, demoOf } from "../demo/demo.ts";
import type { User } from "../session/session.ts";

export type ServerProblem =
  | "invalidAddress"
  | "needsHTTPS"
  | "unreachable"
  | "notHootshelf"
  | "updateServer"
  | "updateApp";

export type ServerCheck =
  | {
      found: true;
      origin: string;
      version: string;
      setupRequired: boolean;
      demo?: DemoInfo;
    }
  | {
      found: false;
      problem: ServerProblem;
      /** Why the server could not be reached, in the system's words. */
      reason?: string;
    };

export const checkTimeoutSeconds = 10;

type Instance = {
  setupRequired: boolean;
  version: string;
  syncFormats?: number[];
};

const isInstance = (body: unknown): body is Instance =>
  typeof body === "object" &&
  body !== null &&
  "setupRequired" in body &&
  typeof body.setupRequired === "boolean" &&
  "version" in body &&
  typeof body.version === "string";

/** Error messages of expo/fetch start with this; the rest is the system's. */
const fetchErrorPrefix = "fetch failed: ";

/**
 * Asks the address for `/api/v1/instance`, which every Hootshelf server
 * answers without sign-in. `reason` is undefined when the server did not
 * answer in time.
 */
export async function checkServer(input: string): Promise<ServerCheck> {
  const origin = serverOrigin(input);
  if (origin === undefined) return { found: false, problem: "invalidAddress" };
  if (addressProblem(origin) === "needsHTTPS") {
    return { found: false, problem: "needsHTTPS" };
  }

  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), checkTimeoutSeconds * 1000);
  let body: unknown;
  try {
    const res = await fetch(`${origin}/api/v1/instance`, {
      credentials: "omit",
      signal: abort.signal,
    });
    body = res.ok ? await res.json().catch(() => null) : null;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      found: false,
      problem: "unreachable",
      reason: abort.signal.aborted
        ? undefined
        : message.replace(fetchErrorPrefix, ""),
    };
  } finally {
    clearTimeout(timer);
  }

  if (!isInstance(body)) return { found: false, problem: "notHootshelf" };
  const formats = body.syncFormats ?? [];
  if (!formats.includes(syncFormat)) {
    // Servers before sync formats existed send none and need an update too.
    const serverIsOlder = formats.every((format) => format < syncFormat);
    return {
      found: false,
      problem: serverIsOlder ? "updateServer" : "updateApp",
    };
  }
  return {
    found: true,
    origin,
    version: body.version,
    setupRequired: body.setupRequired,
    demo: demoOf(body),
  };
}

export type SignInResult =
  | { ok: true; token: string; user: User }
  | { ok: false; error: "invalid" | "network" | "failed" };

const postJson = (url: string, body: unknown) =>
  fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    credentials: "omit",
  });

export function signIn(origin: string, email: string, password: string) {
  return startSession(origin, () =>
    postJson(`${origin}/api/auth/sign-in/email`, { email, password }),
  );
}

/** Creates the first admin, which also signs them in. */
export function setUp(
  origin: string,
  admin: { name: string; email: string; password: string },
) {
  return startSession(origin, () =>
    hc<AppType>(origin, { init: { credentials: "omit" } }).api.v1.setup.$post({
      json: admin,
    }),
  );
}

async function startSession(
  origin: string,
  send: () => Promise<{ ok: boolean; status: number; headers: Headers }>,
): Promise<SignInResult> {
  try {
    const res = await send();
    if (res.status === 401) return { ok: false, error: "invalid" };
    const token = res.ok ? res.headers.get("set-auth-token") : null;
    const user = token ? await currentUser(origin, token) : null;
    return token && user
      ? { ok: true, token, user }
      : { ok: false, error: "failed" };
  } catch {
    return { ok: false, error: "network" };
  }
}

async function currentUser(origin: string, token: string) {
  const res = await fetch(`${origin}/api/auth/get-session`, {
    headers: { Authorization: `Bearer ${token}` },
    credentials: "omit",
  });
  const body = res.ok
    ? ((await res.json()) as { user?: User } | null)
    : undefined;
  if (!body?.user) return null;
  const { id, name, role } = body.user;
  return { id, name, role };
}
