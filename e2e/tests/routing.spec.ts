import { createBook } from "../catalogue.ts";
import {
  admin,
  expect,
  openAccountMenu,
  setupAdmin,
  test,
} from "../fixtures.ts";

test("deep-linking while signed out returns to the intended URL after sign-in", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/library");
  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/library?q=dune");
  await expect(page).toHaveURL(/\/login\?redirect=/);

  await page.getByLabel("Email").fill(admin.email);
  await page.getByLabel("Password").fill(admin.password);
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page).toHaveURL(/\/library\?q=dune$/);
  await expect(page.getByRole("searchbox", { name: "Search" })).toHaveValue(
    "dune",
  );
});

test("unsafe external redirect query on /login is ignored", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/library");
  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/login?redirect=https%3A%2F%2Fevil.example%2Fphish");
  await page.getByLabel("Email").fill(admin.email);
  await page.getByLabel("Password").fill(admin.password);
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page).toHaveURL(/\/library$/);
});

test("unknown routes render the localized 404 fallback", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/does-not-exist");

  await expect(
    page.getByRole("heading", { name: "Page not found" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Back to the library" }).click();
  await expect(page).toHaveURL(/\/library$/);
});

test("opening Add book preserves library filters and current route", async ({
  page,
}) => {
  await setupAdmin(page);
  await createBook(page, { title: "Dune", copy: {} });
  await createBook(page, { title: "Solaris", copy: {} });

  await page.goto("/library?q=dune");
  await expect(page.getByRole("link", { name: /Dune/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Solaris/ })).toHaveCount(0);

  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Add book" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Add a book" });
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/\/library\?.*q=dune/);

  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/library\?q=dune$/);
  await expect(page.getByRole("link", { name: /Dune/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Solaris/ })).toHaveCount(0);

  await page.goto("/loans");
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Add book" })
    .click();
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/\/loans\?add=true$/);
});
