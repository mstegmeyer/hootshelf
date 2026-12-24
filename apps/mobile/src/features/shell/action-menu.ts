import {
  // biome-ignore lint/correctness/useReactNativePlatformComponents: Android has its own menu in action-menu.android.ts
  ActionSheetIOS,
} from "react-native";

export type MenuAction = {
  label: string;
  destructive?: boolean;
  disabled?: boolean;
  /** Given on every one of a menu's choices, true on the current one. */
  checked?: boolean;
  /** Where another group begins: a line above it, on Android only. */
  separated?: boolean;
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
  onCancel,
}: {
  title: string;
  message?: string;
  actions: MenuAction[];
  cancel: string;
  /** Called when the menu is dismissed without a choice. */
  onCancel?: () => void;
}) {
  ActionSheetIOS.showActionSheetWithOptions(
    {
      title,
      message,
      options: [
        ...actions.map((action) =>
          action.checked ? `✓ ${action.label}` : action.label,
        ),
        cancel,
      ],
      cancelButtonIndex: actions.length,
      destructiveButtonIndex: actions.findIndex((action) => action.destructive),
      disabledButtonIndices: actions.flatMap((action, index) =>
        action.disabled ? [index] : [],
      ),
    },
    (index) =>
      index === actions.length ? onCancel?.() : actions[index]?.onPress(),
  );
}
