import { randomUUID } from "expo-crypto";
import { ImpactFeedbackStyle, impactAsync } from "expo-haptics";
import {
  type Actor,
  LocalRefusal,
  type RefusalCode,
} from "../../data/queue.ts";
import type { LocalDb } from "../../data/schema.ts";
import { localDb } from "../../local-db.ts";
import { getSession } from "../session/session.ts";
import { refresh } from "./refresh.ts";

/**
 * Makes a change through the queue as the signed-in user and starts sending
 * it. Returns why the phone refused it, or null when it was saved.
 */
export function saveChange(
  change: (db: LocalDb, actor: Actor) => unknown,
): RefusalCode | null {
  try {
    change(localDb, {
      userId: getSession().user?.id ?? "",
      newId: randomUUID,
    });
  } catch (error) {
    if (error instanceof LocalRefusal) return error.code;
    throw error;
  }
  impactAsync(ImpactFeedbackStyle.Light);
  refresh();
  return null;
}
