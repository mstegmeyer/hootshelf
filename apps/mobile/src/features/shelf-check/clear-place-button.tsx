import { useTranslation } from "react-i18next";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { LocalRefusal } from "../../data/queue.ts";
import { useErrorMessage } from "../server/call.ts";
import { ActionButton, ActionReason } from "../shell/action-button.tsx";
import { largeTextScale } from "../shell/layout.ts";
import { useAction } from "../shell/use-action.ts";

/** "Not here", which says how it went and offers to take it back. */
export function ClearPlaceButton({
  title,
  clear,
  undo,
  onCleared,
  onOver,
}: {
  title: string;
  /** Both throw a `LocalRefusal` when the phone refuses them. */
  clear: () => void;
  undo: () => void;
  onCleared: () => void;
  onOver: () => void;
}) {
  const { t } = useTranslation(["shelf-check", "sync", "common"]);
  const errorMessage = useErrorMessage();
  const large = useWindowDimensions().fontScale > largeTextScale;
  const action = useAction({
    run: async () => {
      clear();
      onCleared();
    },
    undo: async () => undo(),
    settled: onOver,
    isFinal: (error) => error instanceof LocalRefusal,
    errorMessage: (error) =>
      error instanceof LocalRefusal
        ? t("sync:notSent.reasons.notFound.copy")
        : errorMessage(error),
  });
  return (
    <View style={[styles.place, large && styles.placeLarge]}>
      <ActionButton
        action={action}
        words={{ idle: t("clearPlace"), done: t("common:form.done") }}
        about={title}
        variant="secondary"
      />
      <ActionReason action={action} />
    </View>
  );
}

const styles = StyleSheet.create({
  place: { flexShrink: 1, alignItems: "flex-start", gap: 4 },
  placeLarge: { alignItems: "stretch" },
});
