import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { admin, bearer } from "better-auth/plugins";
import { adminAc, userAc } from "better-auth/plugins/admin/access";
import type { Config } from "./config.ts";
import type { Db } from "./db/client.ts";
import * as schema from "./db/schema.ts";

export const roles = ["admin", "member"] as const;
export type Role = (typeof roles)[number];

// Better Auth takes the client address for rate limiting from a request
// header. The server sets this one on every auth request, replacing any value
// a client sent.
const clientAddressHeader = "x-hootshelf-client-address";

// Hashing a password takes 32 MB while it runs. Sign-ins that arrive together
// take turns, so that the server needs this once and not once for each.
let hashing: Promise<unknown> = Promise.resolve();

function inTurn<T>(work: () => Promise<T>) {
  const turn = hashing.then(work);
  hashing = turn.catch(() => {});
  return turn;
}

const password = {
  hash: (password: string) => inTurn(() => hashPassword(password)),
  verify: (data: { hash: string; password: string }) =>
    inTurn(() => verifyPassword(data)),
};

export function createAuth(db: Db, config: Config) {
  return betterAuth({
    secret: config.authSecret,
    // Without BASE_URL the base URL is inferred from each request, so the
    // instance works under whatever address the household uses. Secure cookies
    // then follow BASE_URL: forcing them would break plain-HTTP LAN setups.
    baseURL: config.baseUrl,
    logger: {
      log: (level, message, ...args) => {
        // Working without BASE_URL is intended, see above.
        if (message.startsWith("[better-auth] Base URL is not set")) return;
        console[level]("[Better Auth]", message, ...args);
      },
    },
    ...(config.trustedOrigins.length > 0
      ? { trustedOrigins: config.trustedOrigins }
      : {}),
    basePath: "/api/auth",
    database: drizzleAdapter(db, { provider: "sqlite", schema }),
    emailAndPassword: { enabled: true, disableSignUp: true, password },
    user: {
      additionalFields: {
        language: { type: "string", required: false, input: false },
      },
    },
    // A phone that is opened only now and then should not have to sign in
    // again; using the session extends it.
    session: { expiresIn: 60 * 60 * 24 * 90 },
    plugins: [
      admin({
        roles: { admin: adminAc, member: userAc },
        defaultRole: "member",
        adminRoles: ["admin"],
      }),
      bearer(),
    ],
    advanced: {
      database: { generateId: "uuid" },
      ipAddress: { ipAddressHeaders: [clientAddressHeader] },
      ...(config.baseUrl ? {} : { useSecureCookies: false }),
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;

/**
 * Extracts the client's IP address for rate limiting and session metadata.
 * When `trustProxy` is 0, `X-Forwarded-For` is ignored and `connectionAddress`
 * is used. When `trustProxy` is N >= 1, the Nth entry from the right of
 * `X-Forwarded-For` is used, falling back to `connectionAddress` if there are
 * fewer than N entries.
 */
export function extractClientAddress(
  headers: Headers,
  connectionAddress: string | undefined,
  trustProxy: number,
): string | undefined {
  if (trustProxy >= 1) {
    const entries = headers
      .get("x-forwarded-for")
      ?.split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);
    const hop = entries?.at(-trustProxy);
    if (hop) return hop;
  }
  return connectionAddress;
}

/**
 * Passes a request to Better Auth together with the client's address, without
 * mutating the incoming request's headers.
 */
export function handleAuthRequest(
  auth: Auth,
  request: Request,
  connectionAddress: string | undefined,
  trustProxy = 0,
) {
  const address = extractClientAddress(
    request.headers,
    connectionAddress,
    trustProxy,
  );
  const headers = new Headers(request.headers);
  if (address) headers.set(clientAddressHeader, address);
  else headers.delete(clientAddressHeader);
  return auth.handler(new Request(request, { headers }));
}
