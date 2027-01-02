const openDialogs = () => [
  ...document.querySelectorAll('[role="dialog"]:not([data-leaving])'),
];

/** Where the user is when they press something that opens a window later. */
export function pageNow() {
  return { path: location.pathname, dialogs: openDialogs() };
}

export type Page = ReturnType<typeof pageNow>;

/** Whether nothing was opened over, or instead of, what was there at the press. */
export const isStill = (at: Page) =>
  location.pathname === at.path &&
  openDialogs().every((dialog) => at.dialogs.includes(dialog));
