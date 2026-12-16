import { expect, type Page } from "@playwright/test";

/** The region the web app's toasts appear in. */
export const toasts = (page: Page) =>
  page.getByRole("region", { name: /^Notifications/ });

/**
 * Dismisses the toast once it has arrived and waits until it is gone: a click
 * aimed at what lies under a toast still moving into place lands on the toast.
 */
export async function dismissToast(page: Page) {
  const dismiss = toasts(page).getByRole("button", { name: "Dismiss" });
  await dismiss.click();
  await expect(dismiss).toBeHidden();
}
