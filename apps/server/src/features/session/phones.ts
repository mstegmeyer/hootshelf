import { and, desc, eq, gt, like, or } from "drizzle-orm";
import type { Clock } from "../../clock.ts";
import type { Db } from "../../db/client.ts";
import { session } from "../../db/schema.ts";

/** What a sign-in with a token is stored under, whatever the app called itself. */
export const phoneAgent = "Hootshelf app";

/**
 * The phone apps signed in as this user, newest first, without their tokens.
 * Sessions from before the sign-in stored `phoneAgent` are told by the agents
 * of Android's and iOS's own network code.
 */
export function listPhones(db: Db, clock: Clock, userId: string) {
  return db
    .select({
      id: session.id,
      signedInAt: session.createdAt,
      lastSeenAt: session.updatedAt,
    })
    .from(session)
    .where(
      and(
        eq(session.userId, userId),
        gt(session.expiresAt, new Date(clock.now())),
        or(
          eq(session.userAgent, phoneAgent),
          like(session.userAgent, "okhttp/%"),
          like(session.userAgent, "%CFNetwork%"),
        ),
      ),
    )
    .orderBy(desc(session.createdAt))
    .all()
    .map(({ id, signedInAt, lastSeenAt }) => ({
      id,
      signedInAt: signedInAt.getTime(),
      lastSeenAt: lastSeenAt.getTime(),
    }));
}
