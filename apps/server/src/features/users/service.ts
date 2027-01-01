import { randomFillSync } from "node:crypto";
import { generatePassword } from "@hootshelf/core";
import { APIError } from "better-auth/api";
import { hashPassword } from "better-auth/crypto";
import { and, asc, eq, gt, or } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import { decodeCursor, toPage } from "../../api/pagination.ts";
import type { Auth, Role } from "../../auth.ts";
import type { Clock } from "../../clock.ts";
import type { Paths } from "../../config.ts";
import { countRows, type Db } from "../../db/client.ts";
import {
  account,
  apiKey,
  appPassword,
  mark,
  reading,
  session,
  user,
} from "../../db/schema.ts";
import { deleteCoverFiles } from "../books/covers.ts";
import { deleteUnreferencedBook } from "../books/service.ts";
import { assertChangeable } from "../demo/locks.ts";

export type NewUser = { name: string; email: string; password: string };

type UserRow = {
  id: string;
  name: string;
  email: string;
  role?: string | null;
  createdAt: Date;
};

const toDto = (row: UserRow) => ({
  id: row.id,
  name: row.name,
  email: row.email,
  role: (row.role ?? "member") as Role,
  createdAt: row.createdAt.getTime(),
});

function after(cursor: string) {
  const [createdAt, id] = decodeCursor(cursor, ["number", "string"]);
  const at = new Date(createdAt);
  if (Number.isNaN(at.getTime())) {
    throw new ApiError(400, "bad_request", "Invalid cursor");
  }
  return or(
    gt(user.createdAt, at),
    and(eq(user.createdAt, at), gt(user.id, id)),
  );
}

export function listUsers(
  db: Db,
  { cursor, limit }: { cursor?: string; limit: number },
) {
  const rows = db
    .select()
    .from(user)
    .where(cursor ? after(cursor) : undefined)
    .orderBy(asc(user.createdAt), asc(user.id))
    .limit(limit + 1)
    .all();
  return {
    ...toPage(rows.map(toDto), limit, (u) => [u.createdAt, u.id]),
    total: countUsers(db),
  };
}

export function countUsers(db: Db) {
  return countRows(db, user);
}

/** Without `headers` Better Auth trusts the call; first-run setup relies on that. */
export async function createUser(
  auth: Auth,
  { language, ...input }: NewUser & { role: Role; language?: string | null },
  headers?: Headers,
) {
  try {
    const { user: created } = await auth.api.createUser({
      body: {
        ...input,
        email: input.email.toLowerCase(),
        data: { language },
      },
      headers,
    });
    return toDto(created);
  } catch (err) {
    if (
      err instanceof APIError &&
      err.body?.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL"
    ) {
      throw new ApiError(
        409,
        "email_taken",
        "A user with this email already exists",
      );
    }
    throw err;
  }
}

/** Deletes what signs in for a user without their password. */
export function revokeKeys(db: Pick<Db, "delete">, userId: string) {
  db.delete(apiKey).where(eq(apiKey.userId, userId)).run();
  db.delete(appPassword).where(eq(appPassword.userId, userId)).run();
}

/** Sets a user's password and ends their sessions; an unknown user is 404. */
export async function setPassword(
  db: Db,
  auth: Auth,
  headers: Headers,
  actorId: string,
  userId: string,
  password: string,
  demo: boolean,
  revoke = false,
) {
  const target = findUser(db, userId);
  assertChangeable(demo, target.email);
  if (userId === actorId) {
    throw new ApiError(
      409,
      "own_account",
      "Change your own password with PUT /account/password",
    );
  }
  await auth.api.setUserPassword({
    body: { userId, newPassword: password },
    headers,
  });
  await auth.api.revokeUserSessions({ body: { userId }, headers });
  if (revoke) db.transaction((tx) => revokeKeys(tx, userId));
}

/**
 * Gives the account a generated password and ends its sessions. Asks for no
 * signed-in admin: it is for whoever runs the server, when no admin can sign
 * in any more.
 */
export async function resetPassword(
  db: Db,
  clock: Clock,
  email: string,
  demo: boolean,
  revoke = false,
) {
  const address = email.trim().toLowerCase();
  const target = db.select().from(user).where(eq(user.email, address)).get();
  if (!target) {
    const known = db
      .select({ email: user.email })
      .from(user)
      .orderBy(asc(user.email))
      .all();
    throw new ApiError(
      404,
      "not_found",
      [
        `No account has the email ${address}. These exist:`,
        ...known.map((row) => `  ${row.email}`),
      ].join("\n"),
    );
  }
  assertChangeable(demo, target.email);
  const password = generatePassword((bytes) => randomFillSync(bytes));
  const hash = await hashPassword(password);
  const keys = db.transaction((tx) => {
    tx.update(account)
      .set({ password: hash, updatedAt: new Date(clock.now()) })
      .where(
        and(
          eq(account.userId, target.id),
          eq(account.providerId, "credential"),
        ),
      )
      .run();
    tx.delete(session).where(eq(session.userId, target.id)).run();
    const found = {
      appPasswords: countRows(
        tx,
        appPassword,
        eq(appPassword.userId, target.id),
      ),
      apiKeys: countRows(tx, apiKey, eq(apiKey.userId, target.id)),
    };
    if (revoke) revokeKeys(tx, target.id);
    return found;
  });
  return { name: target.name, password, ...keys };
}

function findUser(db: Pick<Db, "select">, userId: string) {
  const row = db.select().from(user).where(eq(user.id, userId)).get();
  if (!row) throw new ApiError(404, "not_found", "User not found");
  return row;
}

function assertNotLastAdmin(
  db: Pick<Db, "select">,
  target: { role: string | null },
) {
  if (
    target.role === "admin" &&
    countRows(db, user, eq(user.role, "admin")) <= 1
  ) {
    throw new ApiError(409, "last_admin", "The last admin must stay an admin");
  }
}

export function setRole(
  db: Db,
  clock: Clock,
  userId: string,
  role: Role,
  demo: boolean,
) {
  const target = findUser(db, userId);
  assertChangeable(demo, target.email);
  if (role === "member") assertNotLastAdmin(db, target);
  const updated = db
    .update(user)
    .set({ role, updatedAt: new Date(clock.now()) })
    .where(eq(user.id, userId))
    .returning()
    .get();
  return toDto(updated ?? target);
}

/**
 * Removes a user with their reading history, bookmarks and sessions. Books and
 * copies they added stay; a book that only those two kept is deleted.
 */
export async function removeUser(
  db: Db,
  paths: Paths,
  clock: Clock,
  actorId: string,
  userId: string,
  demo: boolean,
) {
  const coverPaths = db.transaction((tx) => {
    const target = findUser(tx, userId);
    assertChangeable(demo, target.email);
    if (userId === actorId) {
      throw new ApiError(
        409,
        "own_account",
        "You cannot remove your own account",
      );
    }
    assertNotLastAdmin(tx, target);
    const readings = tx
      .delete(reading)
      .where(eq(reading.userId, userId))
      .returning({ bookId: reading.bookId })
      .all();
    // Before the check below, which would take them for a reason to keep a book.
    const marks = tx
      .delete(mark)
      .where(eq(mark.userId, userId))
      .returning({ bookId: mark.bookId })
      .all();
    const covers: string[] = [];
    for (const bookId of new Set(
      [...readings, ...marks].map((r) => r.bookId),
    )) {
      const { coverPath } = deleteUnreferencedBook(tx, bookId, clock);
      if (coverPath) covers.push(coverPath);
    }
    tx.delete(user).where(eq(user.id, userId)).run();
    return covers;
  });
  for (const coverPath of coverPaths) {
    await deleteCoverFiles(paths, coverPath);
  }
}
