import { highlightColours } from "@hootshelf/core";
import { useTranslation } from "react-i18next";
import type { Mark } from "../../data/marks.ts";
import { showActionMenu } from "../shell/action-menu";
import { deleteMark, draftOf, saveMark } from "./use-marks.ts";

/** What can be done with one's own mark, and the menu of it. */
export function useMarkActions(
  mark: Mark,
  {
    title,
    onNote,
    onRemoved,
  }: {
    title: string;
    onNote: () => void;
    onRemoved: (mark: Mark) => void;
  },
) {
  const { t } = useTranslation(["marks", "common"]);
  const colour = mark.kind === "highlight" ? mark.colour : null;
  const remove = () => {
    deleteMark(mark.id);
    onRemoved(mark);
  };
  const actions = [
    ...(colour
      ? highlightColours
          .filter((other) => other !== colour)
          .map((other) => ({
            label: t(other),
            onPress: () => saveMark({ ...draftOf(mark), colour: other }),
          }))
      : []),
    { label: mark.note ? t("editNote") : t("addNote"), onPress: onNote },
    ...(colour
      ? [
          {
            label: mark.shared ? t("stopSharing") : t("share"),
            onPress: () => saveMark({ ...draftOf(mark), shared: !mark.shared }),
          },
        ]
      : []),
    {
      label: colour ? t("removeHighlight") : t("remove"),
      destructive: true,
      onPress: remove,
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
