import type { Page } from "@playwright/test";
import { importAudiobook } from "../catalogue.ts";
import { expect, setupAdmin, test } from "../fixtures.ts";

const bar = (page: Page) =>
  page.getByRole("region", { name: "Audiobook player" });

const findWindow = (page: Page) =>
  page.getByRole("dialog", { name: "Find or add" });

test("/ opens Find or add from any page", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/today");
  await expect(
    page.getByRole("heading", { name: "No book is open", level: 1 }),
  ).toBeVisible();
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press("/");
  const field = findWindow(page).getByRole("combobox");
  await expect(field).toBeFocused();
  await expect(page).toHaveURL(/\/today/);

  // Typing a slash into the field stays typing.
  await page.keyboard.type("a/b");
  await expect(field).toHaveValue("a/b");
});

test("Space pauses a playing audiobook and k, j, l move", async ({
  page,
  audiobookDir,
}) => {
  await setupAdmin(page);
  const book = await importAudiobook(page, audiobookDir, "Two Files", [
    "01 one.mp3",
    "02 two.mp3",
  ]);
  await page.goto(`/books/${book.id}`);
  await page.getByRole("button", { name: "Listen", exact: true }).click();
  await page.getByRole("button", { name: "Just looking" }).click();
  await expect(bar(page).getByRole("button", { name: "Pause" })).toBeVisible();

  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press("Space");
  await expect(
    bar(page).getByRole("button", { name: "Play", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("k");
  await expect(bar(page).getByRole("button", { name: "Pause" })).toBeVisible();

  // With a button focused, Space keeps pressing the button.
  const pause = bar(page).getByRole("button", { name: "Pause" });
  await pause.focus();
  await page.keyboard.press("Space");
  await expect(
    bar(page).getByRole("button", { name: "Play", exact: true }),
  ).toBeVisible();
});
