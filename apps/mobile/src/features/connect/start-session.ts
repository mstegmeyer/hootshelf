import { hasUnsent, type Unsent, unsent } from "../session/confirm-sign-out.ts";
import {
  endServerSession,
  getSession,
  replacesCopy,
  signedIn,
} from "../session/session.ts";
import type { SignInResult } from "./server.ts";

/**
 * Signs in on `server` with the answer to `request`, and resolves to why that
 * failed, or to null. It takes until the held deletions of the person before
 * have their answers, so the form stays busy until then.
 */
export async function startSession(
  server: string,
  request: () => Promise<SignInResult>,
  confirmSignOut: (name: string, lost: Unsent) => Promise<boolean>,
) {
  const result = await request();
  if (!result.ok) return result.error;
  // Changes of the person before that never reached the server would go
  // with their copy of the library, so they are only dropped on request.
  const previous = getSession().user;
  const lost = await unsent();
  if (
    previous !== null &&
    hasUnsent(lost) &&
    replacesCopy(server, result.user) &&
    !(await confirmSignOut(previous.name, lost))
  ) {
    endServerSession(server, result.token);
    return null;
  }
  signedIn(server, result.token, result.user);
  return null;
}
