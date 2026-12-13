import { eq } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { Db } from "../../db/client.ts";
import { user } from "../../db/schema.ts";
import { isDemoAccount } from "./accounts.ts";

export function assertChangeable(db: Db, demo: boolean, userId: string): void {
  if (!demo) return;
  const row = db
    .select({ email: user.email })
    .from(user)
    .where(eq(user.id, userId))
    .get();
  if (row && isDemoAccount(row.email)) {
    throw new ApiError(403, "demo_locked", "Demo accounts cannot be changed");
  }
}
