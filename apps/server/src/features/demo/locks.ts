import { eq } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { Db } from "../../db/client.ts";
import { user } from "../../db/schema.ts";
import { isDemoAccount } from "./accounts.ts";

export async function assertChangeable(
  db: Db,
  demo: boolean,
  userId: string,
): Promise<void> {
  if (!demo) return;
  const [row] = await db
    .select({ email: user.email })
    .from(user)
    .where(eq(user.id, userId));
  if (row && isDemoAccount(row.email)) {
    throw new ApiError(403, "demo_locked", "Demo accounts cannot be changed");
  }
}
