import type { InferResponseType } from "hono/client";
import { createApi } from "../../data/api.ts";
import { sharedFormat, syncFormat } from "../../data/pull.ts";
import {
  addressProblem,
  candidateOrigins,
  serverOrigin,
} from "../../data/server-address.ts";
import { type DemoInfo, demoOf } from "../demo/demo.ts";

export type User = { id: string; name: string; role: string };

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

type Instance = InferResponseType<
  ReturnType<typeof createApi>["instance"]["$get"],
  200
>;
type InstanceResponse = Pick<Instance, "setupRequired" | "version"> &
  Partial<Omit<Instance, "setupRequired" | "version">>;

const isInstance = (body: unknown): body is InstanceResponse =>
  typeof body === "object" &&
  body !== null &&
  "setupRequired" in body &&
  typeof body.setupRequired === "boolean" &&
  "version" in body &&
  typeof body.version === "string";

/** Error messages of expo/fetch start with this; the rest is the system's. */
const fetchErrorPrefix = "fetch failed: ";
/** Android's messages name the Java exceptions they wrap, such as `java.net.ConnectException: `. */
const javaExceptionName =
  /\b(?:[a-z_][\w$]*\.)+[A-Z][\w$]*(?:Exception|Error): /g;

/**
 * Asks the address for `/api/v1/instance`, which every Hootshelf server
 * answers without sign-in. An address typed without a scheme on the local
 * network is tried with HTTPS, then with HTTP. `reason` is undefined when
 * the server did not answer in time, and empty when both tries failed to
 * connect: the system's words then add nothing to the app's message.
 */
export async function checkServer(
  input: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ServerCheck> {
  const origin = serverOrigin(input);
  if (origin === undefined) return { found: false, problem: "invalidAddress" };
  if (addressProblem(origin) === "needsHTTPS") {
    return { found: false, problem: "needsHTTPS" };
  }

  const candidates = candidateOrigins(input);
  let check = await checkOrigin(candidates[0] ?? origin, fetchImpl);
  for (const next of candidates.slice(1)) {
    // Only a refused or failed connection tries the next one: a timeout or
    // an answer from something else means the address is the right one.
    if (check.found || check.problem !== "unreachable" || !check.reason) break;
    check = await checkOrigin(next, fetchImpl);
    if (!check.found && check.problem === "unreachable") {
      check = { found: false, problem: "unreachable", reason: "" };
    }
  }
  return check;
}

async function checkOrigin(
  origin: string,
  fetchImpl: typeof fetch,
): Promise<ServerCheck> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), checkTimeoutSeconds * 1000);
  let body: unknown;
  try {
    const res = await createApi(origin, undefined, fetchImpl).instance.$get(
      {},
      { init: { signal: abort.signal } },
    );
    body = res.ok ? await res.json().catch(() => null) : null;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      found: false,
      problem: "unreachable",
      reason: abort.signal.aborted
        ? undefined
        : message.replace(fetchErrorPrefix, "").replace(javaExceptionName, ""),
    };
  } finally {
    clearTimeout(timer);
  }

  if (!isInstance(body)) return { found: false, problem: "notHootshelf" };
  const formats = body.syncFormats ?? [];
  if (sharedFormat(formats) === undefined) {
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

export type VerifySameServerResult =
  | { ok: true; origin: string }
  | {
      ok: false;
      problem: ServerProblem | "expired" | "differentServer" | "needsSetup";
      reason?: string;
    };

/**
 * Checks that `input` reaches a compatible Hootshelf server where the
 * current bearer token is still valid for `expectedUserId`. Without a token
 * or user the session is gone, so nothing is asked of the server.
 */
export async function verifySameServer(
  input: string,
  token: string | null,
  expectedUserId: string | null,
  fetchImpl: typeof fetch = fetch,
): Promise<VerifySameServerResult> {
  if (token === null || expectedUserId === null) {
    return { ok: false, problem: "expired" };
  }
  const check = await checkServer(input, fetchImpl);
  if (!check.found) {
    return { ok: false, problem: check.problem, reason: check.reason };
  }
  if (check.setupRequired) {
    return { ok: false, problem: "needsSetup" };
  }

  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), checkTimeoutSeconds * 1000);
  let user: User | null;
  try {
    user = await currentUser(check.origin, token, fetchImpl, abort.signal);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      problem: "unreachable",
      reason: abort.signal.aborted
        ? undefined
        : message.replace(fetchErrorPrefix, "").replace(javaExceptionName, ""),
    };
  } finally {
    clearTimeout(timer);
  }

  if (user === null) {
    return { ok: false, problem: "expired" };
  }
  if (user.id !== expectedUserId) {
    return { ok: false, problem: "differentServer" };
  }
  return { ok: true, origin: check.origin };
}

export type SignInResult =
  | { ok: true; token: string; user: User }
  | { ok: false; error: "invalid" | "network" | "failed" };

export async function signIn(
  origin: string,
  email: string,
  password: string,
  fetchImpl: typeof fetch = fetch,
): Promise<SignInResult> {
  try {
    const res = await createApi(origin, undefined, fetchImpl).session.$post({
      json: { email, password, token: true },
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as {
        error?: { code?: string };
      } | null;
      // A 400 is an address the server does not take for one: it was typed
      // wrong, as a password can be.
      return body?.error?.code === "invalid_credentials" ||
        [400, 401].includes(res.status)
        ? { ok: false, error: "invalid" }
        : { ok: false, error: "failed" };
    }
    const body = (await res.json().catch(() => null)) as {
      token?: string;
      user?: User;
    } | null;
    if (!body?.token || !body.user) return { ok: false, error: "failed" };
    const { id, name, role } = body.user;
    return { ok: true, token: body.token, user: { id, name, role } };
  } catch {
    return { ok: false, error: "network" };
  }
}

async function currentUser(
  origin: string,
  token: string,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
) {
  const res = await createApi(origin, token, fetchImpl).session.$get(
    {},
    signal ? { init: { signal } } : undefined,
  );
  // Only a 401 says the session is gone; any other failure is the server's.
  if (!res.ok && Number(res.status) !== 401)
    throw new Error(`HTTP ${res.status}`);
  const body = res.ok
    ? ((await res.json().catch(() => null)) as { user?: User } | null)
    : undefined;
  if (!body?.user) return null;
  const { id, name, role } = body.user;
  return { id, name, role };
}
