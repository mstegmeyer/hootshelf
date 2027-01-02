import { highlightColours } from "@hootshelf/core";
import { useTranslation } from "react-i18next";
import { getMark, type Mark } from "../../data/marks.ts";
import { localDb } from "../../local-db.ts";
import { showActionMenu } from "../shell/action-menu";
import { deleteMark, draftOf, saveMark } from "./use-marks.ts";

/** What can be done with one's own mark, and the menu of it. */
export function useMarkActions(
  mark: Mark,
  {
    title,
    onNote,
    onRemoved,
    keepNote,
  }: {
    title: string;
    onNote: () => void;
    onRemoved: (mark: Mark) => void;
    /** Writes what is typed in the mark's note field. */
    keepNote?: () => void;
  },
) {
  const { t } = useTranslation(["marks", "common"]);
  const colour = mark.kind === "highlight" ? mark.colour : null;
  // An action takes the mark as it is at the press, with what was typed, and
  // does nothing with one that is gone, which it would bring back.
  const onMark = (act: (now: Mark) => void) => () => {
    keepNote?.();
    const now = getMark(localDb, mark.id);
    if (now) act(now);
  };
  const actions = [
    ...(colour
      ? highlightColours
          .filter((other) => other !== colour)
          .map((other) => ({
            label: t(other),
            onPress: onMark((now) =>
              saveMark({ ...draftOf(now), colour: other }),
            ),
          }))
      : []),
    {
      label: mark.note ? t("editNote") : t("addNote"),
      onPress: onMark(onNote),
    },
    ...(colour
      ? [
          {
            label: mark.shared ? t("stopSharing") : t("share"),
            onPress: onMark((now) =>
              saveMark({ ...draftOf(now), shared: !mark.shared }),
            ),
          },
        ]
      : []),
    {
      label: colour ? t("removeHighlight") : t("remove"),
      destructive: true,
      onPress: onMark((now) => {
        deleteMark(now.id);
        onRemoved(now);
      }),
    },
  ];
  const menu = () =>
    showActionMenu({ title, cancel: t("common:form.cancel"), actions });
  return {
    menu,
    accessibility: {
      accessibilityActions: actions.map(({ label }) => ({
        name: label,
        label,
      })),
      onAccessibilityAction: ({
        nativeEvent,
      }: {
        nativeEvent: { actionName: string };
      }) =>
        actions
          .find(({ label }) => label === nativeEvent.actionName)
          ?.onPress(),
    },
  };
}
