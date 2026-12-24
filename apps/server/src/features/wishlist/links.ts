import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Clock } from "../../clock.ts";
import type { Db } from "../../db/client.ts";
import { user, wishlistLink } from "../../db/schema.ts";

export function linkToken(db: Db, userId: string): string | null {
  return (
    db
      .select({ token: wishlistLink.token })
      .from(wishlistLink)
      .where(eq(wishlistLink.userId, userId))
      .get()?.token ?? null
  );
}

/** A new link, which ends the old one. */
export function createLink(db: Db, clock: Clock, userId: string) {
  const link = {
    token: randomBytes(24).toString("base64url"),
    createdAt: clock.now(),
  };
  db.insert(wishlistLink)
    .values({ userId, ...link })
    .onConflictDoUpdate({ target: wishlistLink.userId, set: link })
    .run();
  return link.token;
}

export function removeLink(db: Db, userId: string) {
  db.delete(wishlistLink).where(eq(wishlistLink.userId, userId)).run();
}

/** Whose wishlist a link shows, or nothing for a link that does not exist. */
export function linkOwner(db: Db, token: string) {
  return db
    .select({ id: user.id, name: user.name })
    .from(wishlistLink)
    .innerJoin(user, eq(user.id, wishlistLink.userId))
    .where(eq(wishlistLink.token, token))
    .get();
}
