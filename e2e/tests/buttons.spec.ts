import type { Page } from "@playwright/test";
import { expect, setupAdmin, test } from "../fixtures.ts";

/** Opens the genre "Fantasy" in the settings. */
async function openFantasy(page: Page) {
  await setupAdmin(page);
  await page.goto("/settings/genres");
  await page
    .getByRole("list", { name: "Genres" })
    .getByRole("button", { name: /^Fantasy/ })
    .click();
}

test("a saving button keeps focus and width and sends once", async ({
  page,
}) => {
  await openFantasy(page);
  let requests = 0;
  const answer = Promise.withResolvers<void>();
  await page.route("**/api/v1/genres/*", async (route) => {
    requests += 1;
    await answer.promise;
    await route.continue();
  });
  const name = page.getByLabel("Name");
  await name.fill("Fantastic");
  const save = page.getByRole("button", { name: "Save" });
  const width = (await save.boundingBox())?.width;

  // Safari does not focus a button that is clicked, so the keyboard presses it.
  await save.press("Enter");
  await expect(save).toHaveAttribute("aria-busy", "true");
  await expect(save).toHaveAttribute("aria-disabled", "true");
  await expect(save).toBeFocused();
  // The ring has taken the place of the word.
  await expect(save).toHaveCSS("-webkit-text-fill-color", "rgba(0, 0, 0, 0)");
  expect((await save.boundingBox())?.width).toBe(width);
  await page.keyboard.press("Enter");
  await name.press("Enter");
  await save.focus();

  answer.resolve();
  await expect(save).not.toHaveAttribute("aria-busy");
  await expect(save).toBeFocused();
  await expect(page.getByRole("region", { name: "Fantastic" })).toBeVisible();
  expect(requests).toBe(1);
});

test("a refused save says why and can be tried again", async ({ page }) => {
  await openFantasy(page);
  const panel = page.getByRole("region", { name: "Fantasy" });
  const save = panel.getByRole("button", { name: "Save" });
  await panel.getByLabel("Name").fill("Crime");
  await save.press("Enter");
  await expect(panel.getByRole("alert")).toHaveText(
    "There is already a genre with this name.",
  );
  await expect(save).toBeFocused();
  await expect(save).not.toHaveAttribute("aria-busy");
  await expect(save).not.toHaveAttribute("aria-disabled");

  await panel.getByLabel("Name").fill("Fantastic");
  await save.press("Enter");
  await expect(page.getByRole("region", { name: "Fantastic" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("a press at the very edge of a button counts", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/settings/genres");
  const add = page.getByRole("button", { name: "Add genre" });
  const box = await add.boundingBox();
  if (!box) throw new Error("the button is not on the page");
  await page.mouse.move(box.x + 1, box.y + box.height / 2);
  await page.mouse.down();
  // The pressed button has become smaller by now.
  await page.waitForTimeout(500);
  await page.mouse.up();
  await expect(page.getByRole("dialog", { name: "Add a genre" })).toBeVisible();
});
