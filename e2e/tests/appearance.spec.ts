import type { Page } from "@playwright/test";
import { expect, openAccountMenu, setupAdmin, test } from "../fixtures.ts";

const light = { ground: "rgb(238, 242, 236)", bars: "#eef2ec" };
const dark = { ground: "rgb(11, 19, 16)", bars: "#0b1310" };

const background = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);

/** The colours behind the browser's own bars, on a light and on a dark device. */
const bars = (page: Page) =>
  page
    .locator('meta[name="theme-color"]')
    .evaluateAll((tags) => tags.map((tag) => tag.getAttribute("content")));

test("the device's dark appearance is followed and Light overrides it", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await setupAdmin(page);
  await page.goto("/library");
  await expect.poll(() => background(page)).toBe(dark.ground);
  expect(await bars(page)).toEqual([light.bars, dark.bars]);

  await openAccountMenu(page);
  await page.getByRole("menuitemradio", { name: "Light" }).click();
  await expect.poll(() => background(page)).toBe(light.ground);
  expect(await bars(page)).toEqual([light.bars, light.bars]);

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect.poll(() => background(page)).toBe(light.ground);
  expect(await bars(page)).toEqual([light.bars, light.bars]);

  await openAccountMenu(page);
  await page.getByRole("menuitemradio", { name: "Automatic" }).click();
  await expect.poll(() => background(page)).toBe(dark.ground);
});

test("a dialog's backdrop darkens the page in dark appearance", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await setupAdmin(page);
  await page.goto("/locations");
  await page.getByRole("button", { name: "Add location" }).click();
  await expect(
    page.getByRole("dialog", { name: "Add a location" }),
  ).toBeVisible();
  // The browser may report the colour in any notation (oklab, for one), so a
  // canvas turns it into the sRGB form every browser serialises the same way.
  const backdrop = await page.evaluate(() => {
    const overlay = document.querySelector<HTMLElement>(
      "[data-state='open'].fixed.inset-0",
    );
    if (!overlay) return null;
    const context = document.createElement("canvas").getContext("2d");
    if (!context) return null;
    context.fillStyle = getComputedStyle(overlay).backgroundColor;
    return context.fillStyle;
  });
  // The scrim (#06120d) at 46%: dark in dark appearance, not a light veil.
  const [red, green, blue, alpha] = (backdrop ?? "").match(/[\d.]+/g) ?? [];
  expect(Number(alpha)).toBeCloseTo(0.46);
  expect(Math.max(Number(red), Number(green), Number(blue))).toBeLessThan(60);
});

test("Dark applies on a light device", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await setupAdmin(page);
  await page.goto("/library");
  await openAccountMenu(page);
  await page.getByRole("menuitemradio", { name: "Dark" }).click();
  await expect.poll(() => background(page)).toBe(dark.ground);
});
