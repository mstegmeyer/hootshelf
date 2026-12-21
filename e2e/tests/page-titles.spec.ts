import { createBook } from "../catalogue.ts";
import { expect, openAccountMenu, setupAdmin, test } from "../fixtures.ts";

test("each signed-in page names itself in the document title", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/library");
  await expect(page).toHaveTitle("Library · Hootshelf");

  for (const [path, title] of [
    ["/reading", "Reading · Hootshelf"],
    ["/household", "Household · Hootshelf"],
    ["/statistics", "Statistics · Hootshelf"],
    ["/loans", "Loans · Hootshelf"],
    ["/locations", "Locations · Hootshelf"],
    ["/genres", "Genres · Hootshelf"],
    ["/account", "Account · Hootshelf"],
    ["/users", "Users · Hootshelf"],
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

  await openAccountMenu(page);
  await page.getByRole("menuitemradio", { name: "Deutsch" }).click();
  await expect(page).toHaveTitle("Bibliothek · Hootshelf");

  await page.reload();
  await expect(page).toHaveTitle("Bibliothek · Hootshelf");
});
