import { createBook } from "../catalogue.ts";
import { expect, openAccountMenu, setupAdmin, test } from "../fixtures.ts";

test("each signed-in page names itself in the document title", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/library");
  await expect(page).toHaveTitle("Library · Hootshelf");

  for (const [path, title] of [
    ["/today", "Today · Hootshelf"],
    ["/journal", /^Your \d{4} · Hootshelf$/],
    ["/people", "People · Hootshelf"],
  ] as const) {
    await page.goto(path);
    await expect(page).toHaveTitle(title);
  }
});

test("an old address is titled like the page it leads to", async ({ page }) => {
  await setupAdmin(page);
  for (const [path, title] of [
    ["/reading", "Today · Hootshelf"],
    ["/household", "People · Hootshelf"],
    ["/statistics", /^Your \d{4} · Hootshelf$/],
    ["/loans", "People · Hootshelf"],
    ["/locations", "Library · Hootshelf"],
  ] as const) {
    await page.goto(path);
    await expect(page).toHaveTitle(title);
  }
});

test("the sign-in page is titled too", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/library");
  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page).toHaveTitle("Sign in · Hootshelf");
});

test("a book's page is titled with the book's title", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  await expect(page).toHaveTitle("Dune · Hootshelf");
});

test("the document title follows the interface language", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/library");
  await expect(page).toHaveTitle("Library · Hootshelf");

  await page.goto("/settings/account");
  await page
    .getByRole("combobox", { name: "Language" })
    .selectOption("Deutsch");
  await expect(page).toHaveTitle("Du · Einstellungen · Hootshelf");

  await page.goto("/library");
  await expect(page).toHaveTitle("Bibliothek · Hootshelf");
});
