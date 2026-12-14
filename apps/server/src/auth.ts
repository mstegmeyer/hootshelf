import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { admin, bearer } from "better-auth/plugins";
import { adminAc, userAc } from "better-auth/plugins/admin/access";
import type { Config } from "./config.ts";
import type { Db } from "./db/client.ts";
import * as schema from "./db/schema.ts";
import { isDemoAccount } from "./features/demo/accounts.ts";

export const roles = ["admin", "member"] as const;
export type Role = (typeof roles)[number];

// Better Auth takes the client address for rate limiting from a request
// header. The server sets this one on every auth request, replacing any value
// a client sent.
const clientAddressHeader = "x-hootshelf-client-address";

/** Every endpoint of Better Auth's admin plugin. */
const adminPaths = [
  "create-user",
  "list-users",
  "get-user",
  "set-role",
  "set-user-password",
  "update-user",
  "ban-user",
  "unban-user",
  "list-user-sessions",
  "revoke-user-session",
  "revoke-user-sessions",
  "impersonate-user",
  "stop-impersonating",
  "remove-user",
  "has-permission",
];

const demoLockedPaths = [
  "/change-password",
  "/update-user",
  "/revoke-session",
  "/revoke-sessions",
  "/revoke-other-sessions",
];

export function createAuth(db: Db, config: Config) {
  const auth = betterAuth({
    secret: config.authSecret,
    // Without BASE_URL the base URL is inferred from each request, so the
    // instance works under whatever address the household uses. Secure cookies
    // then follow BASE_URL: forcing them would break plain-HTTP LAN setups.
    baseURL: config.baseUrl,
    ...(config.trustedOrigins.length > 0
      ? { trustedOrigins: config.trustedOrigins }
      : {}),
    basePath: "/api/auth",
    database: drizzleAdapter(db, { provider: "sqlite", schema }),
    emailAndPassword: { enabled: true, disableSignUp: true },
    // A phone that is opened only now and then should not have to sign in
    // again; using the session extends it.
    session: { expiresIn: 60 * 60 * 24 * 90 },
    // The users API replaces the admin plugin's HTTP endpoints: it guards the
    // last admin and ends the sessions of a user whose password was reset.
    // The server still calls some of them through auth.api, which this list
    // does not affect.
    disabledPaths: adminPaths.map((path) => `/admin/${path}`),
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (config.demo && demoLockedPaths.includes(ctx.path)) {
          // Not getSessionFromCtx: hooks all see the original request, before
          // the bearer plugin has turned the Authorization header into the
          // session cookie. auth.api.getSession runs that conversion itself.
          const session = await auth.api.getSession({
            headers: ctx.headers ?? new Headers(),
          });
          if (session && isDemoAccount(session.user.email)) {
            throw new APIError("FORBIDDEN", {
              code: "demo_locked",
              message: "Demo accounts cannot be changed",
            });
          }
        }
        if (ctx.path === "/change-password") {
          return {
            context: { body: { ...ctx.body, revokeOtherSessions: true } },
          };
        }
      }),
    },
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
  return auth;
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
