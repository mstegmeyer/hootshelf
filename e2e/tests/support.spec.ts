import { expect, openAccountMenu, setupAdmin, test } from "../fixtures.ts";

test("the account menu links to GitHub Sponsors", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/library");
  await openAccountMenu(page);
  const support = page.getByRole("menuitem", { name: "Support Hootshelf" });
  await expect(support).toHaveAttribute(
    "href",
    "https://github.com/sponsors/mstegmeyer",
  );
  await expect(support).toHaveAttribute("target", "_blank");
});
