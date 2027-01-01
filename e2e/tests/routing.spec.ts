import type { Page } from "@playwright/test";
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

const menu = (page: Page) => page.getByRole("navigation", { name: "Main" });

test("an unknown address says so beside the menu", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/does-not-exist");

  await expect(
    page.getByRole("main").getByRole("heading", { name: "Page not found" }),
  ).toBeVisible();
  await expect(page.getByRole("main")).toHaveCount(1);
  await expect(menu(page)).toBeVisible();
  await page.getByRole("link", { name: "Back to the library" }).click();
  await expect(page).toHaveURL(/\/library$/);
});

test("a page that breaks keeps the menu, and opens when it is tried again", async ({
  page,
}) => {
  await setupAdmin(page);
  const request = "**/api/v1/users/default-language";
  await page.route(request, (route) =>
    route.fulfill({
      status: 400,
      json: { error: { code: "bad_request", message: "broken" } },
    }),
  );
  await page.goto("/settings/users");

  const main = page.getByRole("main");
  await expect(
    main.getByRole("heading", { name: "This page could not be opened" }),
  ).toBeVisible();
  await expect(main.getByRole("alert")).toHaveText(
    "Your books are fine. This page made a mistake.",
  );
  await expect(main).toHaveCount(1);
  await expect(menu(page)).toBeVisible();

  await page.unroute(request);
  await main.getByRole("button", { name: "Try again" }).click();
  await expect(
    main.getByRole("heading", { name: "Users", exact: true }),
  ).toBeVisible();
});

test("a broken page of the menu is called by its name", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/library");
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
  // An answer that the page cannot read, which is a mistake of its own.
  await page.route("**/api/v1/loans/lent?*", (route) =>
    route.fulfill({ json: { items: [null], nextCursor: null } }),
  );
  await menu(page).getByRole("link", { name: "Loans" }).click();

  await expect(
    page.getByRole("heading", { name: "Loans could not be opened" }),
  ).toBeVisible();
  await menu(page).getByRole("link", { name: "Library", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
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

  await dialog.getByRole("button", { name: "Close" }).click();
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
