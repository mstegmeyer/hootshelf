import { createBook } from "../catalogue.ts";
import {
  editDetails,
  expect,
  searchInAddress,
  setupAdmin,
  test,
} from "../fixtures.ts";

test("a narrator leads from the book to their books and the search finds them", async ({
  page,
}) => {
  await setupAdmin(page);
  const momo = await createBook(page, { title: "Momo", copy: {} });
  await createBook(page, { title: "Krabat", copy: {} });

  await page.goto(`/books/${momo.id}`);
  await editDetails(page);
  const dialog = page.getByRole("dialog", { name: "Edit details" });
  await dialog
    .getByRole("textbox", { name: "Narrators" })
    .fill("Anna Thalbach, Jan Weiler");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByText("Read by Anna Thalbach, Jan Weiler"),
  ).toBeVisible();

  await page.getByRole("link", { name: "Jan Weiler" }).click();
  await expect(page).toHaveURL(/\/library\?narrator=/);
  const books = page.getByRole("list", { name: "Books" }).getByRole("listitem");
  await expect(books).toContainText(["Momo"]);

  await page.goto("/library");
  await searchInAddress(page, "thalbach");
  await expect(books).toContainText(["Momo"]);
});
