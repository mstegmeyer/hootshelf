import { createBook } from "../catalogue.ts";
import {
  bookDetails,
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
  // The row comes with the first narrator, or an audiobook.
  await page.request.patch(`/api/v1/books/${momo.id}`, {
    data: { narrators: ["Anna Thalbach"] },
  });
  await page.reload();
  await bookDetails(page)
    .getByRole("button", { name: /^Read by, Add/ })
    .click();
  const name = bookDetails(page).getByRole("textbox", { name: "Read by" });
  await name.fill("Jan Weiler");
  await name.press("Enter");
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
