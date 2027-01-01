import type { Page } from "@playwright/test";
import { expect } from "./fixtures.ts";

export const playerBar = (page: Page) =>
  page.getByRole("region", { name: "Audiobook player" });

/** The large player, which the bar's cover opens, unless it is open already. */
export async function openPlayer(page: Page, title: string) {
  const player = page.getByRole("dialog", { name: title, exact: true });
  if (!(await player.isVisible())) {
    await playerBar(page)
      .getByRole("button", { name: "Show the player controls" })
      .click();
  }
  await expect(player).toBeVisible();
  return player;
}

/** The large player with its transcript, which a narrow window keeps apart. */
export async function openTranscriptView(page: Page, title: string) {
  const player = await openPlayer(page, title);
  const view = player.getByRole("button", { name: "Transcript", exact: true });
  if (await view.isVisible()) await view.click();
  return player;
}
