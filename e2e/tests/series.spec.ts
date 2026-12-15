import { createBook } from "../catalogue.ts";
import { expect, openBookAction, setupAdmin, test } from "../fixtures.ts";

test("creating a series from Edit details and viewing it in order with gaps", async ({
  page,
}) => {
  await setupAdmin(page);
  const first = await createBook(page, {
    title: "Philosopher's Stone",
    authors: ["J. K. Rowling"],
    copy: {},
  });
  const third = await createBook(page, {
    title: "Prisoner of Azkaban",
    authors: ["J. K. Rowling"],
    copy: {},
  });

  // Assign the first book to a new series from Edit details.
  await page.goto(`/books/${first.id}`);
  await openBookAction(page, "Edit details");
  let dialog = page.getByRole("dialog", { name: "Edit details" });
  await dialog.getByRole("combobox", { name: "Series" }).fill("Harry Potter");
  await dialog.getByRole("option", { name: 'Create "Harry Potter"' }).click();
  await dialog.getByLabel("Number").fill("1");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Book 1 of Harry Potter")).toBeVisible();

  // Assign the third book to the existing series with Number 3 (leaving Book 2 as a gap).
  await page.goto(`/books/${third.id}`);
  await openBookAction(page, "Edit details");
  dialog = page.getByRole("dialog", { name: "Edit details" });
  await dialog.getByRole("combobox", { name: "Series" }).fill("Harry");
  await dialog.getByRole("option", { name: "Harry Potter" }).click();
  await dialog.getByLabel("Number").fill("3");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Book 3 of Harry Potter")).toBeVisible();

  // Follow the series link to the library filtered by that series.
  await page.getByRole("link", { name: "Harry Potter" }).click();
  await expect(page).toHaveURL(/\/library\?.*series=/);

  const list = page.getByRole("list", { name: "Books" });
  const items = list.getByRole("listitem");
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).toContainText("Book 1");
  await expect(items.nth(0)).toContainText("Philosopher's Stone");
  await expect(items.nth(1)).toContainText("Book 2 · not in the library");
  await expect(items.nth(2)).toContainText("Book 3");
  await expect(items.nth(2)).toContainText("Prisoner of Azkaban");
});
