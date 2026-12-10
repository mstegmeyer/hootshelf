import type { showActionMenu as showSystemActionMenu } from "./action-menu.ts";
import { presentMenu } from "./action-menu-host.android.tsx";

/** The dialog of `ActionMenuHost`; the iOS file explains the arguments. */
export const showActionMenu: typeof showSystemActionMenu = ({
  title,
  message,
  actions,
  onCancel,
}) => presentMenu({ title, message, items: actions, onCancel });
