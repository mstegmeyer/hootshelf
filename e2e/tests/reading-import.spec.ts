import { expect, setupAdmin, test } from "../fixtures.ts";

const goodreadsHeader =
  "Book Id,Title,Author,Author l-f,Additional Authors,ISBN,ISBN13,My Rating,Average Rating,Publisher,Binding,Number of Pages,Year Published,Original Publication Year,Date Read,Date Added,Bookshelves,Bookshelves with positions,Exclusive Shelf,My Review,Spoiler,Private Notes,Read Count,Owned Copies";

test("importing a Goodreads CSV adds books to Reading and Statistics", async ({
  page,
}) => {
  await setupAdmin(page);

  const year = new Date().getFullYear();
  const csv = [
    goodreadsHeader,
    `1,"Dune",Frank Herbert,"Herbert, Frank",,="0441013597",="9780441013593",5,4.25,Ace,Paperback,688,1990,1965,${year}/02/15,${year}/02/01,,,read,"Unforgettable desert epic",,,,1,0`,
    `2,"Piranesi",Susanna Clarke,"Clarke, Susanna",,="",="",0,4.20,Bloomsbury,Hardcover,272,2020,2020,,${year}/03/01,,,currently-reading,"",,,,0,0`,
  ].join("\n");

  // Open from the Account page.
  await page.goto("/account");
  await page.getByRole("link", { name: "Import reading history" }).click();
  await expect(
    page.getByRole("heading", { name: "Import reading history" }),
  ).toBeVisible();

  // Upload the Goodreads CSV.
  await page.locator('input[type="file"]').setInputFiles({
    name: "goodreads_library_export.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv, "utf8"),
  });

  await expect(page.getByText("Goodreads export")).toBeVisible();
  await expect(page.getByText("Dune")).toBeVisible();
  await expect(page.getByText("Piranesi")).toBeVisible();

  // Confirm the import.
  await page.getByRole("button", { name: "Import 2 entries" }).click();
  await expect(
    page.getByText(
      "Imported 2 reading entries (2 new books added, 0 skipped).",
    ),
  ).toBeVisible();

  // Verify the currently-reading book appears on the Reading page.
  await page.getByRole("link", { name: "Go to Reading" }).click();
  await expect(page.getByText("Piranesi").first()).toBeVisible();

  // Verify the finished book appears in Statistics for the current year.
  await page.goto("/statistics");
  await expect(page.getByRole("heading", { name: "Statistics" })).toBeVisible();
  await expect(page.getByText("1").first()).toBeVisible();
});
