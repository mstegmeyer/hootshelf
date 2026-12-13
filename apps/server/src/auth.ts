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
 * Passes a request to Better Auth together with the client's address. With
 * BASE_URL set the server is behind a reverse proxy, so the connection comes
 * from the proxy and the client's address is the one the proxy appended to
 * X-Forwarded-For.
 */
export function handleAuthRequest(
  auth: Auth,
  request: Request,
  connectionAddress: string | undefined,
) {
  const forwarded = auth.options.baseURL
    ? request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim()
    : undefined;
  const address = forwarded || connectionAddress;
  if (address) request.headers.set(clientAddressHeader, address);
  else request.headers.delete(clientAddressHeader);
  return auth.handler(request);
}
