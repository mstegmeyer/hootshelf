import { ApiError } from "../../api/errors.ts";
import { isDemoAccount } from "./accounts.ts";

export function assertChangeable(demo: boolean, email: string): void {
  if (demo && isDemoAccount(email)) {
    throw new ApiError(403, "demo_locked", "Demo accounts cannot be changed");
  }
}
