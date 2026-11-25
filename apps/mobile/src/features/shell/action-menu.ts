import {
  // biome-ignore lint/correctness/useReactNativePlatformComponents: the app is iOS only until the plan's Android phase, which settles the platform differences
  ActionSheetIOS,
} from "react-native";

type MenuAction = {
  label: string;
  destructive?: boolean;
  disabled?: boolean;
  onPress: () => void;
};

/**
 * The system's action sheet for what can be done with one card or row.
 * `message` says why an action is disabled.
 */
export function showActionMenu({
  title,
  message,
  actions,
  cancel,
}: {
  title: string;
  message?: string;
  actions: MenuAction[];
  cancel: string;
}) {
  ActionSheetIOS.showActionSheetWithOptions(
    {
      title,
      message,
      options: [...actions.map((action) => action.label), cancel],
      cancelButtonIndex: actions.length,
      destructiveButtonIndex: actions.findIndex((action) => action.destructive),
      disabledButtonIndices: actions.flatMap((action, index) =>
        action.disabled ? [index] : [],
      ),
    },
    (index) => actions[index]?.onPress(),
  );
}
