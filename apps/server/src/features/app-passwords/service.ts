import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { SessionUser as AuthSessionUser } from "../../api/router.ts";
import { createSlidingWindow } from "../../api/sliding-window.ts";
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
  /** False for a password from before KOReader could sync. */
  syncs: boolean;
  unknownBookAt: number | null;
};

const hashSecret = (secret: string) =>
  createHash("sha256").update(secret).digest("hex");

function matchesHash(secret: string, storedHex: string): boolean {
  const actual = Buffer.from(hashSecret(secret), "hex");
  const expected = Buffer.from(storedHex, "hex");
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

// Without the look-alikes l, o, 0 and 1; 32 of them, so a byte masks to one
// without bias: 100 bits.
const secretAlphabet = "abcdefghijkmnpqrstuvwxyz23456789";
const secretLength = 20;

const newSecret = () =>
  [...randomBytes(secretLength)]
    .map((byte) => secretAlphabet[byte & 31])
    .join("");

const md5 = (text: string) => createHash("md5").update(text).digest("hex");

/**
 * KOReader sends only the MD5 of what was typed, so the spellings a password
 * is accepted in are fixed when it is made: bare, and in the groups of four it
 * is shown in.
 */
const keyHashes = (secret: string) =>
  [secret, secret.match(/.{1,4}/g)?.join(" ") ?? secret]
    .map((spelling) => hashSecret(md5(spelling)))
    .join(" ");

const summary = {
  id: appPassword.id,
  name: appPassword.name,
  createdAt: appPassword.createdAt,
  lastUsedAt: appPassword.lastUsedAt,
  keyHashes: appPassword.keyHashes,
  unknownBookAt: appPassword.unknownBookAt,
};

const toSummary = ({
  keyHashes,
  ...row
}: Omit<AppPasswordSummary, "syncs"> & {
  keyHashes: string | null;
}): AppPasswordSummary => ({ ...row, syncs: keyHashes !== null });

/** Lists a user's app passwords, newest first. Never returns a hash. */
export function listAppPasswords(db: Db, userId: string): AppPasswordSummary[] {
  return db
    .select(summary)
    .from(appPassword)
    .where(eq(appPassword.userId, userId))
    .orderBy(desc(appPassword.createdAt), desc(appPassword.id))
    .all()
    .map(toSummary);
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
  const secret = newSecret();
  const created = db
    .insert(appPassword)
    .values({
      userId: accountUser.id,
      name,
      hash: hashSecret(secret),
      keyHashes: keyHashes(secret),
      createdAt: clock.now(),
    })
    .returning(summary)
    .get();
  return { appPassword: toSummary(created), secret };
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

/** `lastUsedAt` is rewritten only when the stored time is this old. */
const lastUsedGraceMs = 60_000;

/** The user with this address who may sign in, and their app passwords. */
function findSigningIn(db: Db, email: string) {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;
  const found = db.select().from(user).where(eq(user.email, normalized)).get();
  if (!found || found.banned) return null;
  const passwords = db
    .select()
    .from(appPassword)
    .where(eq(appPassword.userId, found.id))
    .all();
  return { user: found, passwords };
}

/** Covers and files are requested in bursts: a recent time is not rewritten. */
function touch(
  db: Db,
  clock: Clock,
  password: { id: string; lastUsedAt: number | null },
) {
  const now = clock.now();
  if (
    password.lastUsedAt === null ||
    now - password.lastUsedAt >= lastUsedGraceMs
  ) {
    db.update(appPassword)
      .set({ lastUsedAt: now })
      .where(eq(appPassword.id, password.id))
      .run();
  }
}

/**
 * Verifies an email and app password, typed with or without spaces. Updates
 * `lastUsedAt` (at most once a minute) and returns the user on success, or
 * null when invalid or banned.
 */
export function verifyAppPassword(
  db: Db,
  clock: Clock,
  email: string,
  secret: string,
): AuthSessionUser | null {
  const found = findSigningIn(db, email);
  if (!found || !secret) return null;
  const spellings = [secret, secret.replaceAll(" ", "")];
  const matched = found.passwords.filter((row) =>
    spellings.some((spelling) => matchesHash(spelling, row.hash)),
  )[0];
  if (!matched) return null;
  touch(db, clock, matched);
  return found.user;
}

/**
 * Verifies what KOReader sends: an email and the MD5 of an app password.
 * Returns the user and the password used.
 */
export function verifyKosyncKey(
  db: Db,
  clock: Clock,
  email: string,
  key: string,
): { user: AuthSessionUser; passwordId: string } | null {
  const found = findSigningIn(db, email);
  const matched = found?.passwords.find((row) =>
    row.keyHashes?.split(" ").some((hash) => matchesHash(key, hash)),
  );
  if (!found || !matched) return null;
  touch(db, clock, matched);
  return { user: found.user, passwordId: matched.id };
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
  /** Failures per address and email together. */
  maxFailures: 10,
  /** Failures per address over all emails, a higher ceiling. */
  maxFailuresPerAddress: 50,
  windowMs: 60_000,
  /** The most keys the limiter keeps; the oldest go first. */
  maxEntries: 10_000,
};

/**
 * Tracks failed HTTP Basic authentication attempts per client address and
 * email together, so one misconfigured reader does not lock out the others
 * behind the same address. A higher per-address ceiling still stops guessing
 * across many emails. Built once per app instance so tests stay isolated.
 */
export function createBasicAuthRateLimiter(
  maxFailures = basicAuthRateLimit.maxFailures,
  windowMs = basicAuthRateLimit.windowMs,
  maxFailuresPerAddress = basicAuthRateLimit.maxFailuresPerAddress,
  maxEntries = basicAuthRateLimit.maxEntries,
) {
  // Keys are an address alone or an address with an email.
  const attempts = createSlidingWindow(windowMs, maxEntries);

  const addressKey = (ip: string) => `a\0${ip}`;
  const pairKey = (ip: string, email: string) =>
    `p\0${ip}\0${email.trim().toLowerCase()}`;

  return {
    check(
      ip: string,
      email: string,
      now: number,
    ): { limited: false } | { limited: true; retryAfterSeconds: number } {
      const waits = [
        attempts.wait(pairKey(ip, email), maxFailures, now),
        attempts.wait(addressKey(ip), maxFailuresPerAddress, now),
      ].filter((wait) => wait !== null);
      if (waits.length === 0) return { limited: false };
      return { limited: true, retryAfterSeconds: Math.max(...waits) };
    },
    recordFailure(ip: string, email: string, now: number) {
      attempts.record(now, pairKey(ip, email), addressKey(ip));
    },
    /** How many keys are kept, for tests. */
    size: attempts.size,
  };
}

export type BasicAuthRateLimiter = ReturnType<
  typeof createBasicAuthRateLimiter
>;
