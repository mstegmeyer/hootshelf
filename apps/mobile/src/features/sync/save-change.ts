import { randomUUID } from "expo-crypto";
import {
  type Actor,
  LocalRefusal,
  type RefusalCode,
} from "../../data/queue.ts";
import type { LocalDb } from "../../data/schema.ts";
import { localDb } from "../../local-db.ts";
import { getSession } from "../session/session.ts";
import { feel } from "../shell/feel.ts";
import { refresh } from "./refresh.ts";

type MakeChange = (db: LocalDb, actor: Actor) => unknown;

/**
 * Makes a change through the queue as the signed-in user and starts sending
 * it. Throws a `LocalRefusal` when the phone refuses it. For a change that no
 * press makes, such as a held deletion's.
 */
export function queueChange(change: MakeChange) {
  change(localDb, {
    userId: getSession().user?.id ?? "",
    newId: randomUUID,
  });
  refresh();
}

/**
 * `queueChange` for a press, which the hand feels. Returns why the phone
 * refused the change, or null when it was saved.
 */
export function saveChange(change: MakeChange): RefusalCode | null {
  try {
    queueChange(change);
  } catch (error) {
    if (error instanceof LocalRefusal) return error.code;
    throw error;
  }
  feel("press");
  return null;
}
