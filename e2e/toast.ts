import type { Page } from "@playwright/test";

/** The region the web app's toasts appear in. */
export const toasts = (page: Page) =>
  page.getByRole("region", { name: /^Notifications/ });
