// What needs a look: changes that did not arrive and scanned books to add.

import {
  listRefused,
  listStuck,
  type RefusedChange,
  type StuckChange,
} from "./queue-list.ts";
import type { LocalDb } from "./schema.ts";
import {
  type IsScanHeld,
  listToAdd,
  type ToAddEntry,
  toAddCount,
} from "./to-add.ts";

export type Activity =
  | { kind: "refused"; change: RefusedChange }
  | { kind: "stuck"; change: StuckChange }
  | { kind: "toAdd"; entry: ToAddEntry };

export function listActivity(db: LocalDb): Activity[] {
  return [
    ...listRefused(db).map((change) => ({ kind: "refused" as const, change })),
    ...listStuck(db).map((change) => ({ kind: "stuck" as const, change })),
    ...listToAdd(db).map((entry) => ({ kind: "toAdd" as const, entry })),
  ];
}

export const activityCount = (db: LocalDb, isHeld?: IsScanHeld) =>
  listActivity(db).filter((item) => item.kind !== "toAdd").length +
  toAddCount(db, isHeld);
