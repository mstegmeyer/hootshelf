import type { Language } from "@hootshelf/locales/web";
import { APIError } from "better-auth/api";
import { eq } from "drizzle-orm";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { ApiError } from "../../api/errors.ts";
import { type Auth, handleAuthRequest, type Role } from "../../auth.ts";
import type { Clock } from "../../clock.ts";
import type { Db } from "../../db/client.ts";
import { user } from "../../db/schema.ts";
import { assertChangeable } from "../demo/locks.ts";
import { revokeKeys } from "../users/service.ts";
import { phoneAgent } from "./phones.ts";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  language: string | null;
};

export function toSessionUser(user: {
  id: string;
  name: string;
  email: string;
  role?: string | null;
  language?: string | null;
}): SessionUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role === "admin" ? "admin" : "member",
    language: user.language ?? null,
  };
}

/** Maps Better Auth's error codes and statuses into the API's `ApiError`. */
export function mapAuthError(
  status: number,
  code: string | undefined,
  message: string | undefined,
): ApiError {
  if (status === 429) {
    return new ApiError(
      429,
      "too_many_requests",
      message || "Too many requests",
    );
  }
  switch (code) {
    case "INVALID_EMAIL_OR_PASSWORD":
      return new ApiError(
        401,
        "invalid_credentials",
        message || "Invalid email or password",
      );
    case "INVALID_PASSWORD":
      return new ApiError(400, "wrong_password", message || "Invalid password");
    case "PASSWORD_TOO_SHORT":
      return new ApiError(
        400,
        "password_too_short",
        message || "Password is too short",
      );
    default: {
      const codeForStatus: Record<number, ApiError["code"]> = {
        400: "bad_request",
        401: "unauthorized",
        403: "forbidden",
        404: "not_found",
        409: "conflict",
      };
      return new ApiError(
        (status >= 400 && status < 600 ? status : 400) as ContentfulStatusCode,
        codeForStatus[status] ?? "bad_request",
        message || "Request failed",
      );
    }
  }
}

function rethrowAuthError(err: unknown): never {
  if (err instanceof ApiError) throw err;
  if (err instanceof APIError) {
    const body = err.body as { code?: string; message?: string } | undefined;
    throw mapAuthError(
      err.statusCode,
      body?.code,
      body?.message ?? err.message,
    );
  }
  throw err;
}

/**
 * Signs in through Better Auth's handler so its rate limiter and client
 * address tracking run identically to direct requests.
 */
export async function signInWithEmail(
  auth: Auth,
  request: Request,
  connectionAddress: string | undefined,
  trustProxy: number,
  input: { email: string; password: string; token?: boolean },
): Promise<{ user: SessionUser; token?: string; cookies: string[] }> {
  const headers = new Headers();
  headers.set("content-type", "application/json");
  for (const name of [
    "x-forwarded-for",
    "x-forwarded-proto",
    "x-forwarded-host",
    "host",
    "origin",
    "user-agent",
  ]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  // Only apps ask for a token; this is how their sessions are told apart.
  if (input.token) headers.set("user-agent", phoneAgent);
  const url = new URL("/api/auth/sign-in/email", request.url);
  const authRequest = new Request(url.toString(), {
    method: "POST",
    headers,
    body: JSON.stringify({ email: input.email, password: input.password }),
  });
  const res = await handleAuthRequest(
    auth,
    authRequest,
    connectionAddress,
    trustProxy,
  );
  const body = (await res.json().catch(() => null)) as {
    code?: string;
    message?: string;
    user?: Parameters<typeof toSessionUser>[0];
  } | null;

  if (!res.ok) {
    throw mapAuthError(res.status, body?.code, body?.message);
  }
  if (!body?.user) {
    throw new ApiError(500, "internal", "Sign-in returned no user");
  }
  const token = res.headers.get("set-auth-token") ?? undefined;
  return {
    user: toSessionUser(body.user),
    token: input.token ? token : undefined,
    cookies: input.token ? [] : res.headers.getSetCookie(),
  };
}

export async function signOutSession(
  auth: Auth,
  headers: Headers,
): Promise<string[]> {
  try {
    const { headers: outHeaders } = await auth.api.signOut({
      headers,
      returnHeaders: true,
    });
    return outHeaders.getSetCookie();
  } catch (err) {
    rethrowAuthError(err);
  }
}

export async function updateAccountName(
  auth: Auth,
  headers: Headers,
  user: SessionUser,
  demo: boolean,
  name: string,
): Promise<SessionUser> {
  assertChangeable(demo, user.email);
  try {
    await auth.api.updateUser({ body: { name }, headers });
    return { ...user, name };
  } catch (err) {
    rethrowAuthError(err);
  }
}

export function updateAccountLanguage(
  db: Db,
  clock: Clock,
  account: SessionUser,
  demo: boolean,
  language: Language | null,
): SessionUser {
  assertChangeable(demo, account.email);
  db.update(user)
    .set({ language, updatedAt: new Date(clock.now()) })
    .where(eq(user.id, account.id))
    .run();
  return { ...account, language };
}

export async function changeAccountPassword(
  db: Db,
  auth: Auth,
  headers: Headers,
  user: SessionUser,
  demo: boolean,
  input: {
    currentPassword: string;
    newPassword: string;
    token?: boolean;
    revokeKeys?: boolean;
  },
): Promise<{ token?: string; cookies: string[] }> {
  assertChangeable(demo, user.email);
  try {
    const { response, headers: outHeaders } = await auth.api.changePassword({
      body: {
        currentPassword: input.currentPassword,
        newPassword: input.newPassword,
        revokeOtherSessions: true,
      },
      headers,
      returnHeaders: true,
    });
    if (input.revokeKeys) db.transaction((tx) => revokeKeys(tx, user.id));
    const newToken =
      outHeaders.get("set-auth-token") ?? response.token ?? undefined;
    return {
      token: input.token ? newToken : undefined,
      cookies: input.token ? [] : outHeaders.getSetCookie(),
    };
  } catch (err) {
    rethrowAuthError(err);
  }
}
