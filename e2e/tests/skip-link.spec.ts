import { expect, setupAdmin, test } from "../fixtures.ts";

test("a skip link is the first stop and moves focus into the main content", async ({
  page,
  browserName,
}) => {
  await setupAdmin(page);
  await page.goto("/library");
  await expect(
    page
      .getByRole("navigation")
      .getByRole("link", { name: "Library", exact: true }),
  ).toBeVisible();

  // Safari on macOS skips links on Tab unless "Press Tab to highlight each
  // item" is on; Option-Tab reaches them either way.
  await page.keyboard.press(browserName === "webkit" ? "Alt+Tab" : "Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  expect((await skip.boundingBox())?.width ?? 0).toBeGreaterThan(50);

  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
});
