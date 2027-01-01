import type { LocalDb } from "./schema.ts";
import { getVersion } from "./version.ts";

/**
 * `read`, whose last answer is kept for whoever asks the same again before the
 * copy changes: what two screens on top of each other show is read once.
 */
export function readOnce<Args extends unknown[], Answer>(
  read: (db: LocalDb, ...args: Args) => Answer,
) {
  let last: { asked: unknown[]; answer: Answer } | undefined;
  return (db: LocalDb, ...args: Args): Answer => {
    const asked = [db, getVersion(), ...args];
    if (!last || asked.some((value, i) => value !== last?.asked[i])) {
      last = { asked, answer: read(db, ...args) };
    }
    return last.answer;
  };
}
