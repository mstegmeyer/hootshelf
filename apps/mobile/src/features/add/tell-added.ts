import { actionTimes } from "@hootshelf/core";
import { t } from "i18next";
import { LocalRefusal, removeBooks } from "../../data/queue.ts";
import { localDb } from "../../local-db.ts";
import { clearStatus } from "../reading/clear-status.ts";
import { callServer, errorCode, Unreachable } from "../server/call.ts";
import { getSession } from "../session/session.ts";
import { showSnackbar } from "../shell/snackbar.tsx";
import { refresh } from "../sync/refresh.ts";
import { queueChange } from "../sync/save-change.ts";
import {
  type Added,
  canTakeBack,
  settle,
  type TakeBackServer,
  takeBack,
} from "./take-back.ts";

export const takeBackServer: TakeBackServer = {
  refresh: () => refresh(),
  remove: (input) => queueChange((db, actor) => removeBooks(db, actor, input)),
  async deleteLoan(id) {
    try {
      await callServer((api) => api.loans[":id"].$delete({ param: { id } }));
    } catch (error) {
      // Deleted elsewhere: there is nothing left to take back.
      if (errorCode(error as Error) !== "not_found") throw error;
    }
  },
  clearReading: (bookId, seen) => clearStatus(bookId, seen),
};

async function undo(userId: string, added: Added) {
  const stays = () =>
    showSnackbar({
      message: t("remove.stays", { ns: "books", title: added.title }),
    });
  try {
    if ((await takeBack(localDb, userId, added, takeBackServer)) === "kept")
      stays();
  } catch (error) {
    if (errorCode(error as Error) === "reading_changed") return stays();
    showSnackbar({
      message:
        error instanceof Unreachable
          ? t("needsServer", { ns: "sync" })
          : error instanceof LocalRefusal
            ? t("remove.lentUnknown", { ns: "books" })
            : t("errors.generic", { ns: "common" }),
      tone: "error",
    });
  }
}

/**
 * Says what was added, with Undo, wherever one is by then. Apart from the card,
 * which may be gone long before the server has answered.
 */
export async function tellAdded(added: Added, message: string) {
  const userId = getSession().user?.id ?? "";
  // Undo works on the copy, which has to have the book first. Without it there
  // is none later: by then what was added may have been moved or lent.
  const copied = canTakeBack(added) && (await refresh());
  if (getSession().user?.id !== userId) return;
  if (!copied) {
    showSnackbar({ message });
    return;
  }
  const made = settle(localDb, userId, added);
  showSnackbar({
    message,
    action: {
      label: t("action.undo", { ns: "common" }),
      onPress: () => void undo(userId, made),
    },
    undoMs: actionTimes.undo,
  });
}
