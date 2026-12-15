import type { Page } from "@playwright/test";
import { createBook } from "../catalogue.ts";
import { expect, setupAdmin, test } from "../fixtures.ts";
import { setStatus } from "../reading.ts";

test.skip(({ isMobile }) => !isMobile, "the sheet is the phone's");

async function seedBooks(page: Page) {
  await setupAdmin(page);
  const books = [];
  for (const title of ["Dune", "Atlas", "Middlemarch"])
    books.push(await createBook(page, { title, copy: {} }));
  return books;
}

const openSheet = async (page: Page) => {
  await page.getByRole("button", { name: "Sort and filter" }).click();
  return page.getByRole("dialog", { name: "Sort and filter" });
};

test("sorting by title in the sheet survives a reload", async ({ page }) => {
  await seedBooks(page);
  await page.goto("/library");
  const books = page.getByRole("list", { name: "Books" }).getByRole("listitem");
  await expect(books).toContainText(["Middlemarch", "Atlas", "Dune"]);

  const sheet = await openSheet(page);
  const sortRow = sheet.getByRole("button", { name: /^Sort by/ });
  await expect(sortRow).toContainText("Recently added");
  await sortRow.click();
  await page.getByRole("radio", { name: "Title" }).click();
  await expect(page).toHaveURL(/sort=title/);
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(sheet).toBeHidden();
  await expect(books).toContainText(["Atlas", "Dune", "Middlemarch"]);

  await page.reload();
  await expect(books).toContainText(["Atlas", "Dune", "Middlemarch"]);
  await openSheet(page);
  await expect(sortRow).toContainText("Title");
});

test("a reading status narrows the list and Reset clears it", async ({
  page,
}) => {
  const [dune] = await seedBooks(page);
  await setStatus(page.request, dune?.id ?? "", "reading");
  await page.goto("/library");
  const books = page.getByRole("list", { name: "Books" }).getByRole("listitem");
  const button = page.getByRole("button", { name: "Sort and filter" });
  const marker = "Sorting or filters are on";
  await expect(books).toHaveCount(3);
  await expect(button).not.toHaveAccessibleDescription(marker);

  const sheet = await openSheet(page);
  // Every book is printed and in no place: neither filter could narrow.
  await expect(sheet.getByRole("button", { name: /^Format/ })).toHaveCount(0);
  await expect(sheet.getByRole("button", { name: /^Place/ })).toHaveCount(0);
  const row = sheet.getByRole("button", { name: /^Status/ });
  await row.click();
  await expect(page.getByRole("radio")).toHaveCount(3);
  const reading = page.getByRole("radio", { name: "Reading", exact: true });
  await expect(reading).toHaveAccessibleDescription("1");
  await reading.click();
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(books).toHaveCount(1);
  await expect(books).toContainText(["Dune"]);
  await expect(button).toHaveAccessibleDescription(marker);

  await page.getByRole("searchbox").fill("Dune");
  await expect(page).toHaveURL(/q=Dune/);
  await openSheet(page);
  await sheet.getByRole("button", { name: "Reset" }).click();
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(button).not.toHaveAccessibleDescription(marker);
  await expect(page.getByRole("searchbox")).toHaveValue("Dune");
  await expect(books).toHaveCount(1);
});

test("a filter's chip opens its list and clears the choice", async ({
  page,
}) => {
  const [dune] = await seedBooks(page);
  await setStatus(page.request, dune?.id ?? "", "reading");
  await page.goto("/library");
  const books = page.getByRole("list", { name: "Books" }).getByRole("listitem");

  await page.getByRole("button", { name: "Status", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Status" })
    .getByRole("radio", { name: "Reading", exact: true })
    .click();
  await expect(books).toHaveCount(1);
  await page
    .getByRole("button", { name: "Remove filter Status: Reading" })
    .click();
  await expect(books).toHaveCount(3);
});
