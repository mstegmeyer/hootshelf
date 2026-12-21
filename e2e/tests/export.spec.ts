import { readFile } from "node:fs/promises";
import { createBook } from "../catalogue.ts";
import { expect, openAccountMenu, setupAdmin, test } from "../fixtures.ts";

test("exporting the library and reading history as CSV from the account page", async ({
  page,
}) => {
  await setupAdmin(page);
  await createBook(page, {
    title: "Über die Brücke",
    authors: ["Clara Müller"],
    copy: { format: "hardcover" },
  });

  await page.goto("/library");
  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: "Account" }).click();

  const section = page.getByRole("region", { name: "Import & export" });
  await expect(section).toBeVisible();

  const libraryDownloadPromise = page.waitForEvent("download");
  await section.getByRole("link", { name: "Library CSV" }).click();
  const libraryDownload = await libraryDownloadPromise;
  expect(libraryDownload.suggestedFilename()).toMatch(
    /^hootshelf-library-\d{4}-\d{2}-\d{2}\.csv$/,
  );
  const libraryBytes = await readFile(await libraryDownload.path());
  expect([...libraryBytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const libraryLines = libraryBytes.subarray(3).toString("utf8").split("\r\n");
  expect(libraryLines[0]).toBe(
    "Title,Subtitle,Authors,Series,Series position,ISBNs,Year,Pages,Language,Genre,Reading status,Format,Location,Lent to,Added",
  );
  expect(libraryLines[1]).toContain("Über die Brücke");

  const readingDownloadPromise = page.waitForEvent("download");
  await section.getByRole("link", { name: "Reading history CSV" }).click();
  const readingDownload = await readingDownloadPromise;
  expect(readingDownload.suggestedFilename()).toMatch(
    /^hootshelf-reading-\d{4}-\d{2}-\d{2}\.csv$/,
  );
  const readingBytes = await readFile(await readingDownload.path());
  expect([...readingBytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const readingLines = readingBytes.subarray(3).toString("utf8").split("\r\n");
  expect(readingLines[0]).toBe(
    "Title,Authors,Status,Started,Finished,Pages,Last page,Last time",
  );
});
