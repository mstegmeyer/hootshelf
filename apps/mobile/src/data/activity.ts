// What needs a look: changes that did not arrive, scanned books to add and
// shelf checks that are not finished.

import {
  listRefused,
  listStuck,
  type RefusedChange,
  type StuckChange,
} from "./queue-list.ts";
import type { LocalDb } from "./schema.ts";
import { listChecks } from "./shelf-check.ts";
import {
  type IsScanHeld,
  listToAdd,
  type ToAddEntry,
  toAddCount,
} from "./to-add.ts";

export type Activity =
  | { kind: "refused"; change: RefusedChange }
  | { kind: "stuck"; change: StuckChange }
  | { kind: "toAdd"; entry: ToAddEntry }
  | { kind: "check"; check: ReturnType<typeof listChecks>[number] };

export type IsActivityHeld = (
  key: Parameters<IsScanHeld>[0] | `place:${string}`,
) => boolean;

/** Without checks whose place is about to go; a held scan keeps its row. */
export function listActivity(
  db: LocalDb,
  isHeld: IsActivityHeld = () => false,
): Activity[] {
  return [
    ...listRefused(db).map((change) => ({ kind: "refused" as const, change })),
    ...listStuck(db).map((change) => ({ kind: "stuck" as const, change })),
    ...listToAdd(db).map((entry) => ({ kind: "toAdd" as const, entry })),
    ...listChecks(db)
      .filter((check) => !isHeld(`place:${check.locationId}`))
      .map((check) => ({ kind: "check" as const, check })),
  ];
}

export const activityCount = (db: LocalDb, isHeld?: IsActivityHeld) =>
  listActivity(db, isHeld).filter((item) => item.kind !== "toAdd").length +
  toAddCount(db, isHeld);
