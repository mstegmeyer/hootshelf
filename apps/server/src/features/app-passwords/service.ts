import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { SessionUser as AuthSessionUser } from "../../api/router.ts";
import type { Clock } from "../../clock.ts";
import type { Db } from "../../db/client.ts";
import { appPassword, user } from "../../db/schema.ts";
import { assertChangeable } from "../demo/locks.ts";
import type { SessionUser } from "../session/service.ts";

export type AppPasswordSummary = {
  id: string;
  name: string;
  createdAt: number;
  lastUsedAt: number | null;
};

const hashSecret = (secret: string) =>
  createHash("sha256").update(secret).digest("hex");

function matchesHash(secret: string, storedHex: string): boolean {
  const actual = Buffer.from(hashSecret(secret), "hex");
  const expected = Buffer.from(storedHex, "hex");
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

/** Lists a user's app passwords, newest first. Never returns the hash. */
export function listAppPasswords(db: Db, userId: string): AppPasswordSummary[] {
  return db
    .select({
      id: appPassword.id,
      name: appPassword.name,
      createdAt: appPassword.createdAt,
      lastUsedAt: appPassword.lastUsedAt,
    })
    .from(appPassword)
    .where(eq(appPassword.userId, userId))
    .orderBy(desc(appPassword.createdAt), desc(appPassword.id))
    .all();
}

/** Creates an app password and returns the plaintext secret once. */
export function createAppPassword(
  db: Db,
  clock: Clock,
  accountUser: SessionUser,
  demo: boolean,
  name: string,
): { appPassword: AppPasswordSummary; secret: string } {
  assertChangeable(demo, accountUser.email);
  const secret = randomBytes(24).toString("base64url");
  const created = db
    .insert(appPassword)
    .values({
      userId: accountUser.id,
      name,
      hash: hashSecret(secret),
      createdAt: clock.now(),
    })
    .returning({
      id: appPassword.id,
      name: appPassword.name,
      createdAt: appPassword.createdAt,
      lastUsedAt: appPassword.lastUsedAt,
    })
    .get();
  return { appPassword: created, secret };
}

/** Revokes an app password owned by the user. */
export function revokeAppPassword(
  db: Db,
  accountUser: SessionUser,
  demo: boolean,
  id: string,
): void {
  assertChangeable(demo, accountUser.email);
  const result = db
    .delete(appPassword)
    .where(and(eq(appPassword.id, id), eq(appPassword.userId, accountUser.id)))
    .run();
  if (result.changes === 0) {
    throw new ApiError(404, "not_found", "App password not found");
  }
}

/**
 * Verifies an email and app password. Updates `lastUsedAt` and returns the
 * user on success, or null when invalid or banned.
 */
export function verifyAppPassword(
  db: Db,
  clock: Clock,
  email: string,
  secret: string,
): AuthSessionUser | null {
  const normalized = email.trim().toLowerCase();
  if (!normalized || !secret) return null;
  const found = db.select().from(user).where(eq(user.email, normalized)).get();
  if (!found || found.banned) return null;

  const passwords = db
    .select({ id: appPassword.id, hash: appPassword.hash })
    .from(appPassword)
    .where(eq(appPassword.userId, found.id))
    .all();

  let matchedId: string | null = null;
  for (const row of passwords) {
    if (matchesHash(secret, row.hash)) {
      matchedId = row.id;
    }
  }
  if (!matchedId) return null;

  db.update(appPassword)
    .set({ lastUsedAt: clock.now() })
    .where(eq(appPassword.id, matchedId))
    .run();
  return found;
}

/** Parses an HTTP `Authorization: Basic ...` header. */
export function parseBasicAuth(
  header: string | undefined,
): { email: string; secret: string } | null {
  if (!header) return null;
  const match = /^Basic\s+(.+)$/i.exec(header.trim());
  if (!match?.[1]) return null;
  let decoded: string;
  try {
    decoded = Buffer.from(match[1], "base64").toString("utf8");
  } catch {
    return null;
  }
  const colon = decoded.indexOf(":");
  if (colon <= 0) return null;
  const email = decoded.slice(0, colon);
  const secret = decoded.slice(colon + 1);
  if (!email || !secret) return null;
  return { email, secret };
}

export const basicAuthRateLimit = {
  maxFailures: 10,
  windowMs: 60_000,
};

/**
 * Tracks failed HTTP Basic authentication attempts per client address.
 * Built once per app instance so tests stay isolated.
 */
export function createBasicAuthRateLimiter(
  maxFailures = basicAuthRateLimit.maxFailures,
  windowMs = basicAuthRateLimit.windowMs,
) {
  const attempts = new Map<string, number[]>();

  const recentFor = (ip: string, now: number) => {
    const cutoff = now - windowMs;
    const list = attempts.get(ip);
    if (!list) return [];
    const recent = list.filter((at) => at > cutoff);
    if (recent.length === 0) attempts.delete(ip);
    else attempts.set(ip, recent);
    return recent;
  };

  return {
    check(
      ip: string,
      now: number,
    ): { limited: false } | { limited: true; retryAfterSeconds: number } {
      const recent = recentFor(ip, now);
      if (recent.length < maxFailures) return { limited: false };
      const oldest = recent[0] ?? now;
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((oldest + windowMs - now) / 1000),
      );
      return { limited: true, retryAfterSeconds };
    },
    recordFailure(ip: string, now: number) {
      const recent = recentFor(ip, now);
      recent.push(now);
      attempts.set(ip, recent);
    },
  };
}

export type BasicAuthRateLimiter = ReturnType<
  typeof createBasicAuthRateLimiter
>;
