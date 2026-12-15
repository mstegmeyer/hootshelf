import { expect, openAccountMenu, setupAdmin, test } from "../fixtures.ts";

const background = (page: import("@playwright/test").Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test("the device's dark appearance is followed and Light overrides it", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await setupAdmin(page);
  await page.goto("/library");
  await expect.poll(() => background(page)).toBe("rgb(18, 20, 19)");

  await openAccountMenu(page);
  await page.getByRole("menuitemradio", { name: "Light" }).click();
  await expect.poll(() => background(page)).toBe("rgb(251, 251, 249)");

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect.poll(() => background(page)).toBe("rgb(251, 251, 249)");

  await openAccountMenu(page);
  await page.getByRole("menuitemradio", { name: "Automatic" }).click();
  await expect.poll(() => background(page)).toBe("rgb(18, 20, 19)");
});

test("Dark applies on a light device", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await setupAdmin(page);
  await page.goto("/library");
  await openAccountMenu(page);
  await page.getByRole("menuitemradio", { name: "Dark" }).click();
  await expect.poll(() => background(page)).toBe("rgb(18, 20, 19)");
});
