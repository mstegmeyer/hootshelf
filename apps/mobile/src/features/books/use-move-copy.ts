import { actionTimes } from "@hootshelf/core";
import { useTranslation } from "react-i18next";
import type { BookDetail } from "../../data/library.ts";
import { listLocations } from "../../data/locations.ts";
import { moveCopies } from "../../data/queue.ts";
import { localDb } from "../../local-db.ts";
import { feel } from "../shell/feel.ts";
import { showSnackbar } from "../shell/snackbar.tsx";
import { usePickSheet } from "../shell/use-pick-sheet.ts";
import { saveChange } from "../sync/save-change.ts";

type Copy = BookDetail["copies"][number];

/** Asks where a copy stands now and moves it at once, offline too. */
export function useMoveCopy(book: BookDetail) {
  const { t } = useTranslation(["books", "common"]);
  const pick = usePickSheet();

  return (copy: Copy) => {
    const from = copy.location?.id ?? null;
    const move = (locationId: string | null) =>
      saveChange((db, actor) =>
        moveCopies(db, actor, [{ copyId: copy.id, locationId }]),
      );
    // Read now: a place that is deleted later has no name to say.
    const fromName = copy.location?.path.at(-1) ?? t("copies.noLocation");
    const tell = (key: "head.placeGone" | "head.oldPlaceGone") =>
      showSnackbar({ message: t(key, { place: fromName }), tone: "error" });
    pick({
      kind: "place",
      title: t("head.moveTitle"),
      subtitle: book.title,
      value: from,
      noneLabel: t("copies.noLocation"),
      allowNew: true,
      onPick: (to) => {
        if (to === from) return;
        if (move(to)) return tell("head.placeGone");
        feel("done");
        const name = listLocations(localDb).find(({ id }) => id === to)?.name;
        showSnackbar({
          message:
            name === undefined
              ? t("head.movedNone")
              : t("head.moved", { place: name }),
          undoMs: actionTimes.undo,
          action: {
            label: t("common:action.undo"),
            onPress: () => {
              if (move(from)) tell("head.oldPlaceGone");
            },
          },
        });
      },
    });
  };
}
