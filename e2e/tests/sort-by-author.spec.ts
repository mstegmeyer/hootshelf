import { createBook } from "../catalogue.ts";
import { detail, expect, openDetail, setupAdmin, test } from "../fixtures.ts";

test("sorting by author uses the surname and the Sort as field", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "The phone layout has no sort menu");
  await setupAdmin(page);
  for (const [title, author] of [
    ["Moby-Dick", "Herman Melville"],
    ["The Neverending Story", "Michael Ende"],
    ["Foucault's Pendulum", "Umberto Eco"],
    ["A Wizard of Earthsea", "Ursula K. Le Guin"],
  ] as const) {
    await createBook(page, { title, authors: [author], copy: {} });
  }
  await page.goto("/library");
  await page.getByRole("button", { name: /^Sort:/ }).click();
  await page.getByRole("menuitemradio", { name: "Author" }).click();

  const books = page.getByRole("list", { name: "Books" }).getByRole("listitem");
  await expect(books).toContainText([
    "Foucault's Pendulum",
    "The Neverending Story",
    "A Wizard of Earthsea",
    "Moby-Dick",
  ]);

  await page.getByRole("link", { name: /Moby-Dick/ }).click();
  await expect(detail(page, "Sorted under")).toContainText("Melville, Herman");
  const sortAs = await openDetail(page, "Sorted under");
  await sortAs.fill("Ahab");
  await sortAs.press("Enter");
  await expect(detail(page, "Sorted under")).toContainText("Ahab");

  await page.goBack();
  await expect(books).toContainText([
    "Moby-Dick",
    "Foucault's Pendulum",
    "The Neverending Story",
    "A Wizard of Earthsea",
  ]);
});
