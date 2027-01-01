import type { Page } from "@playwright/test";
import { createBook, createLocation } from "../catalogue.ts";
import { expect, setupAdmin, test } from "../fixtures.ts";
import { closeFilters, openFilters, pick } from "../pick.ts";
import { setStatus } from "../reading.ts";

async function seedBooks(page: Page) {
  await setupAdmin(page);
  const books = [];
  for (const title of ["Dune", "Atlas", "Middlemarch"])
    books.push(await createBook(page, { title, copy: {} }));
  return books;
}

const listed = (page: Page) =>
  page.getByRole("list", { name: "Books" }).getByRole("listitem");

test("sorting by title survives a reload", async ({ page }) => {
  await seedBooks(page);
  await page.goto("/library");
  await expect(listed(page)).toContainText(["Middlemarch", "Atlas", "Dune"]);

  await page.getByRole("button", { name: "Sort: Recently added" }).click();
  await page.getByRole("menuitemradio", { name: "Title" }).click();
  await expect(page).toHaveURL(/sort=title/);
  await expect(listed(page)).toContainText(["Atlas", "Dune", "Middlemarch"]);

  await page.reload();
  await expect(listed(page)).toContainText(["Atlas", "Dune", "Middlemarch"]);
  await expect(page.getByRole("button", { name: "Sort: Title" })).toBeVisible();
});

test("a reading status narrows the list and Clear clears it", async ({
  page,
}) => {
  const [dune] = await seedBooks(page);
  await setStatus(page.request, dune?.id ?? "", "reading");
  await page.goto("/library");
  const button = page.getByRole("button", { name: "Filter", exact: true });
  await expect(listed(page)).toHaveCount(3);
  await expect(button).not.toHaveAccessibleDescription(/set/);

  const panel = await openFilters(page);
  // Every book is printed and in no place: neither filter could narrow.
  await expect(panel.getByRole("group", { name: "Format" })).toHaveCount(0);
  await expect(panel.getByRole("tree", { name: "Place" })).toHaveCount(0);
  const reading = panel.getByRole("button", { name: "Reading", exact: true });
  await expect(reading).toHaveAccessibleDescription("1");
  await reading.click();
  const show = panel.getByRole("button", { name: "Show 1 book" });
  await show.click();
  await expect(panel).toBeHidden();
  await expect(button).toBeFocused();
  await expect(listed(page)).toHaveText([/Dune/]);
  await expect(button).toHaveAccessibleDescription("1 filter set");

  await page.getByRole("searchbox").fill("Dune");
  await expect(page).toHaveURL(/q=Dune/);
  await openFilters(page);
  await panel.getByRole("button", { name: "Clear", exact: true }).click();
  await closeFilters(page);
  await expect(button).not.toHaveAccessibleDescription(/set/);
  await expect(page.getByRole("searchbox")).toHaveValue("Dune");
  await expect(listed(page)).toHaveCount(1);
});

test("a filter that is on is taken away by its chip", async ({ page }) => {
  const [dune] = await seedBooks(page);
  await setStatus(page.request, dune?.id ?? "", "reading");
  await page.goto("/library?reading=reading&q=Dune");
  await expect(listed(page)).toHaveCount(1);

  await page
    .getByRole("button", { name: "Remove filter Search: Dune" })
    .click();
  const chip = page.getByRole("button", {
    name: "Remove filter Status: Reading",
  });
  await expect(chip).toBeFocused();
  await chip.click();
  await expect(listed(page)).toHaveCount(3);
  await expect(
    page.getByRole("button", { name: "Filter", exact: true }),
  ).toBeFocused();
});

test("books that do not fit stay until the panel closes, and an empty result says what to drop", async ({
  page,
}) => {
  await setupAdmin(page);
  const study = await createLocation(page, "Study");
  await createBook(page, { title: "Dune", copy: { locationId: study.id } });
  await createBook(page, { title: "Momo", copy: {} });
  await page.goto("/library");
  await expect(listed(page)).toHaveCount(2);

  await openFilters(page);
  await pick(page, "Study");
  await expect(page).toHaveURL(/location=/);
  // Behind the panel the list is out of reach of the roles.
  await expect(page.locator('[aria-label="Books"] li')).toHaveCount(2);
  await closeFilters(page);
  await expect(listed(page)).toHaveText([/Dune/]);

  await page.goto(`/library?location=${study.id}&format=audiobook`);
  await expect(
    page.getByRole("heading", { name: "No audiobook stands in Study" }),
  ).toBeVisible();
  await expect(page.getByText("Without “Audiobook” there is 1.")).toBeVisible();
  await page.getByRole("button", { name: "Drop “Audiobook”" }).click();
  await expect(listed(page)).toHaveText([/Dune/]);

  // A place that is gone is no error.
  await page.goto("/library?location=gone");
  await expect(
    page.getByRole("button", { name: "Drop “Place”" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Clear all filters" }).click();
  await expect(listed(page)).toHaveCount(2);
});
