import { actionTimes } from "@hootshelf/core";
import { useTranslation } from "react-i18next";
import { loadLocations } from "../../data/locations.ts";
import { moveCopies } from "../../data/queue.ts";
import { standsAt } from "../../data/shelves.ts";
import { localDb } from "../../local-db.ts";
import { showSnackbar } from "../shell/snackbar.tsx";
import { saveChange } from "../sync/save-change.ts";

export type Move = { copyId: string; from: string | null; to: string | null };

/**
 * Puts copies elsewhere, offline too, says where they stand now and offers to
 * take it back.
 */
export function useMoveCopies() {
  const { t } = useTranslation(["places", "common"]);
  const move = (moves: Move[]) => {
    const refused = saveChange((db, actor) =>
      moveCopies(
        db,
        actor,
        moves.map(({ copyId, to }) => ({ copyId, locationId: to })),
      ),
    );
    if (refused) {
      showSnackbar({ message: t("common:errors.generic"), tone: "error" });
    }
    return !refused;
  };

  /** `title` for the one copy of a book that is moved by itself. */
  return (moves: Move[], title?: string) => {
    const moved = moves.filter(({ from, to }) => from !== to);
    const to = moved[0]?.to;
    if (to === undefined || !move(moved)) return;
    const place =
      loadLocations(localDb).find(({ id }) => id === to)?.name ?? "";
    const count = moved.length;
    showSnackbar({
      message:
        to === null
          ? title === undefined
            ? t("noPlaceNowMany", { count })
            : t("noPlaceNow", { title })
          : title === undefined
            ? t("standsInMany", { count, place })
            : t("standsIn", { title, place }),
      undoMs: actionTimes.undo,
      action: {
        label: t("common:action.undo"),
        // Not what somebody has put elsewhere in the meantime.
        onPress: () => {
          const back = moved.filter(({ copyId }) =>
            standsAt(localDb, copyId, to),
          );
          if (back.length === 0) return;
          move(back.map((each) => ({ ...each, from: to, to: each.from })));
        },
      },
    });
  };
}
