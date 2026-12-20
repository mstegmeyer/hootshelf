import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildEpub } from "../../apps/server/src/test/epub.ts";
import { expect, openAccountMenu, setupAdmin, test } from "../fixtures.ts";

test("e-books in the import folder go into the library at once", async ({
  page,
  audiobookDir,
}) => {
  await setupAdmin(page);
  const importDir = join(audiobookDir, "_import");
  mkdirSync(join(importDir, "Shelf"), { recursive: true });
  writeFileSync(
    join(importDir, "Shelf", "first.epub"),
    buildEpub({ title: "First Import", authors: ["Ada Author"] }),
  );
  writeFileSync(
    join(importDir, "second.epub"),
    buildEpub({ title: "Second Import", authors: ["Bea Writer"] }),
  );

  await page.goto("/library");
  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: "Import e-books" }).click();
  await expect(
    page.getByRole("heading", { name: "Import e-books" }),
  ).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "What to do with First Import" }),
  ).toHaveValue("new");
  await expect(
    page.getByRole("combobox", { name: "What to do with Second Import" }),
  ).toHaveValue("new");

  await page.getByRole("button", { name: "Import 2 books" }).first().click();
  await expect(page.getByText("2 books imported.")).toBeVisible();
  await page.getByRole("link", { name: "Go to the library" }).click();

  await expect(page.getByText("First Import").first()).toBeVisible();
  await expect(page.getByText("Second Import").first()).toBeVisible();
  await page.getByText("First Import").first().click();
  await expect(page.getByRole("region", { name: "E-book" })).toBeVisible();

  // Nothing is left to import.
  await page.goto("/import");
  await expect(
    page.getByText("The import folder holds no e-books."),
  ).toBeVisible();
});
