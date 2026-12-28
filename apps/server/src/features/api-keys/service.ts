import { and, desc, eq } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { SessionUser as AuthSessionUser } from "../../api/router.ts";
import { hashSecret, randomSecret } from "../../api/secret.ts";
import type { Clock } from "../../clock.ts";
import type { Db } from "../../db/client.ts";
import { apiKey, type keyAccesses, user } from "../../db/schema.ts";
import { assertChangeable } from "../demo/locks.ts";
import type { SessionUser } from "../session/service.ts";

export type KeyAccess = (typeof keyAccesses)[number];

export type ApiKeySummary = {
  id: string;
  name: string;
  access: KeyAccess;
  createdAt: number;
  lastUsedAt: number | null;
};

export type KeyCaller = {
  user: AuthSessionUser;
  apiKey: { id: string; access: KeyAccess };
};

export const keyPrefix = "hoot_";
const secretLength = 32;

/** The API key a request carries, if its bearer value is one. */
export function sentKey(authHeader: string | undefined) {
  const value = authHeader?.match(/^Bearer\s+(.*)$/i)?.[1]?.trim();
  return value?.startsWith(keyPrefix) ? value : null;
}

const summary = {
  id: apiKey.id,
  name: apiKey.name,
  access: apiKey.access,
  createdAt: apiKey.createdAt,
  lastUsedAt: apiKey.lastUsedAt,
};

/** Lists a user's keys, newest first. Never returns a hash. */
export function listApiKeys(db: Db, userId: string): ApiKeySummary[] {
  return db
    .select(summary)
    .from(apiKey)
    .where(eq(apiKey.userId, userId))
    .orderBy(desc(apiKey.createdAt), desc(apiKey.id))
    .all();
}

export function createApiKey(
  db: Db,
  clock: Clock,
  accountUser: SessionUser,
  demo: boolean,
  input: { name: string; access: KeyAccess },
): { apiKey: ApiKeySummary; secret: string } {
  assertChangeable(demo, accountUser.email);
  const secret = keyPrefix + randomSecret(secretLength);
  const created = db
    .insert(apiKey)
    .values({
      userId: accountUser.id,
      name: input.name,
      access: input.access,
      hash: hashSecret(secret),
      createdAt: clock.now(),
    })
    .returning(summary)
    .get();
  return { apiKey: created, secret };
}

export function revokeApiKey(
  db: Db,
  accountUser: SessionUser,
  demo: boolean,
  id: string,
): void {
  assertChangeable(demo, accountUser.email);
  const result = db
    .delete(apiKey)
    .where(and(eq(apiKey.id, id), eq(apiKey.userId, accountUser.id)))
    .run();
  if (result.changes === 0) {
    throw new ApiError(404, "not_found", "API key not found");
  }
}

/** `lastUsedAt` is rewritten only when the stored time is this old. */
const lastUsedGraceMs = 60_000;

/**
 * The caller behind a secret, or null when no key has it or its user is
 * banned. Updates `lastUsedAt`, at most once a minute.
 */
export function verifyApiKey(
  db: Db,
  clock: Clock,
  secret: string,
): KeyCaller | null {
  const found = db
    .select({ key: apiKey, user })
    .from(apiKey)
    .innerJoin(user, eq(user.id, apiKey.userId))
    .where(eq(apiKey.hash, hashSecret(secret)))
    .get();
  if (!found || found.user.banned) return null;
  const { id, access, lastUsedAt } = found.key;
  const now = clock.now();
  if (lastUsedAt === null || now - lastUsedAt >= lastUsedGraceMs) {
    db.update(apiKey).set({ lastUsedAt: now }).where(eq(apiKey.id, id)).run();
  }
  return { user: found.user, apiKey: { id, access } };
}
