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
  await expect(
    page.getByText("No books match your search and filters."),
  ).toBeVisible();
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

  await expect(page).toHaveURL(/\/today$/);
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
  await page.getByRole("link", { name: "Go to Today" }).click();
  await expect(page).toHaveURL(/\/today$/);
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
    main.getByRole("heading", { name: "Who can sign in" }),
  ).toBeVisible();
});

test("a broken page of the menu is called by its name", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/library");
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
  // An answer that the page cannot read, which is a mistake of its own.
  await page.route("**/api/v1/contacts", (route) =>
    route.fulfill({ json: { items: [null] } }),
  );
  await menu(page).getByRole("link", { name: "People" }).click();

  await expect(
    page.getByRole("heading", { name: "People could not be opened" }),
  ).toBeVisible();
  await menu(page).getByRole("link", { name: "Library", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
});

test("an address that asks for Find or add preserves library filters and current route", async ({
  page,
}) => {
  await setupAdmin(page);
  await createBook(page, { title: "Dune", copy: {} });
  await createBook(page, { title: "Solaris", copy: {} });

  await page.goto("/library?q=dune");
  await expect(page.getByRole("link", { name: /Dune/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Solaris/ })).toHaveCount(0);

  await page.goto("/library?q=dune&add=true&title=Momo");
  const dialog = page.getByRole("dialog", { name: "Find or add" });
  await expect(dialog.getByRole("combobox")).toHaveValue("Momo");
  await expect(page).toHaveURL(/\/library\?q=dune$/);

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/library\?q=dune$/);
  await expect(page.getByRole("link", { name: /Dune/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Solaris/ })).toHaveCount(0);

  await page.goto("/people?add=true&title=Momo");
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/\/people$/);

  await page.goto("/library?add=true");
  await expect(dialog.getByRole("combobox")).toHaveValue("");
  await expect(page).toHaveURL(/\/library$/);
});

const oldAddresses = [
  ["/reading", "/today"],
  ["/statistics", "/journal"],
  ["/loans", "/people"],
  ["/household", "/people"],
  ["/household?view=wishlists", "/people#wishes"],
  ["/locations", "/library?view=shelves"],
] as const;

/** The old address with "Find or add" asked for, and where that leads. */
const withAdd = (old: string) => {
  const from = new URL(old, "http://x");
  from.searchParams.set("add", "true");
  from.searchParams.set("title", "Momo");
  return `${from.pathname}${from.search}`;
};

/** The words are taken out of the address once the window has them. */
const address = (page: Page) => {
  const { pathname, search, hash } = new URL(page.url());
  return `${pathname}${search}${hash}`;
};

test("the old addresses lead on, and keep what they asked for", async ({
  page,
}) => {
  await setupAdmin(page);
  const dialog = page.getByRole("dialog", { name: "Find or add" });

  for (const [old, home] of oldAddresses) {
    await page.goto(withAdd(old));
    await expect(dialog).toBeVisible();
    await expect.poll(() => address(page)).toBe(home);
  }
});

test("Back does not run into an old address", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/journal");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  await page.goto("/loans");
  await expect(page).toHaveURL(/\/people$/);
  await page.goBack();

  await expect(page).toHaveURL(/\/journal$/);
});

test("signing in leads through an old address to its new home", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/library");
  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/household?view=wishlists&add=true&title=Momo");
  await expect(page).toHaveURL(/\/login\?redirect=/);
  await page.getByLabel("Email").fill(admin.email);
  await page.getByLabel("Password").fill(admin.password);
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page.getByRole("dialog", { name: "Find or add" })).toBeVisible();
  await expect.poll(() => address(page)).toBe("/people#wishes");
});

test("the menu has the four places and no others", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/library");
  const places = menu(page).getByRole("list").getByRole("link");

  await expect(places).toHaveText(["Today", "Library", "Journal", "People"]);
  for (const name of ["Today", "Journal", "People", "Library"]) {
    await menu(page).getByRole("link", { name, exact: true }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(
      menu(page).getByRole("link", { name, exact: true }),
    ).toHaveAttribute("aria-current", "page");
  }
});

test("a book's page belongs to the Library, and the settings to no place", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  const current = menu(page).getByRole("list").locator('[aria-current="page"]');

  await expect(current).toHaveText("Library");
  await page.goto("/settings/account");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(current).toHaveCount(0);
});
