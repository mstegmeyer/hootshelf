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
    page.getByRole("button", { name: "Drop “a place that is gone”" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Clear all filters" }).click();
  await expect(listed(page)).toHaveCount(2);
  await expect(page.getByRole("heading", { name: "Library" })).toBeFocused();
});

/** Keeps the requests to `url` waiting until the returned function is called. */
async function holdBack(page: Page, url: string) {
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(url, async (route) => {
    await released;
    await route.continue();
  });
  return release;
}

test("a place or genre that is gone is named so and can be taken away", async ({
  page,
}) => {
  await seedBooks(page);
  await page.goto("/library?genre=gone");
  await expect(
    page.getByRole("button", { name: "Drop “a genre that is gone”" }),
  ).toBeVisible();
  await page
    .getByRole("button", {
      name: "Remove filter Genre: a genre that is gone",
    })
    .click();
  await expect(listed(page)).toHaveCount(3);

  await page.goto("/library?location=gone");
  await expect(
    page.getByRole("button", {
      name: "Remove filter Place: a place that is gone",
    }),
  ).toBeVisible();
  const panel = await openFilters(page);
  await expect(
    panel.getByRole("treeitem", { name: "a place that is gone" }),
  ).toHaveAttribute("aria-selected", "true");
  await pick(page, "All places");
  await expect(page).not.toHaveURL(/location=/);
});

test("the heading takes the focus when a filter that fits nothing is dropped", async ({
  page,
}) => {
  await seedBooks(page);
  await page.goto("/library?format=audiobook");
  await page.getByRole("button", { name: "Drop “Audiobook”" }).click();
  await expect(listed(page)).toHaveCount(3);
  await expect(page.getByRole("heading", { name: "Library" })).toBeFocused();
});

test("a chip is there or gone at once, whatever the list still shows", async ({
  page,
}) => {
  await seedBooks(page);
  await page.goto("/library?q=Dune");
  await expect(listed(page)).toHaveCount(1);
  const release = await holdBack(page, "**/api/v1/books?*");

  await page
    .getByRole("button", { name: "Remove filter Search: Dune" })
    .click();
  await expect(
    page.getByRole("button", { name: /^Remove filter/ }),
  ).toHaveCount(0);
  release();
  await expect(listed(page)).toHaveCount(3);
});

test("the panel's button says no number that is not yet known", async ({
  page,
}) => {
  const [dune] = await seedBooks(page);
  await setStatus(page.request, dune?.id ?? "", "reading");
  await page.goto("/library");
  const panel = await openFilters(page);
  const show = panel.getByRole("button", { name: "Show 3 books" });
  await expect(show).toBeVisible();
  const release = await holdBack(page, "**/api/v1/books/facets?*");

  await panel.getByRole("button", { name: "Reading", exact: true }).click();
  await expect(show).toHaveAttribute("aria-busy", "true");
  await expect(panel.locator("[aria-live]")).toHaveText("");
  release();
  await expect(
    panel.getByRole("button", { name: "Show 1 book" }),
  ).not.toHaveAttribute("aria-busy");
  await expect(panel.locator("[aria-live]")).toHaveText("Show 1 book");
});

test("a lent book about to be removed is not counted as lent", async ({
  page,
}) => {
  const [dune] = await seedBooks(page);
  const lent = await page.request.post("/api/v1/loans/lent", {
    data: {
      copyId: dune?.copies[0]?.id,
      contact: { name: "Jo" },
      startedOn: "2026-12-01",
    },
  });
  expect(lent.ok()).toBe(true);
  await page.goto("/library");
  const count = page.getByRole("link", { name: "1 of them lent" });
  await expect(count).toHaveAttribute("href", "/people");

  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.getByRole("checkbox", { name: "Dune" }).check();
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(listed(page)).toHaveCount(2);
  await expect(count).toBeHidden();
});

test("a panel that turns from sheet to column keeps what was unfolded and typed", async ({
  page,
}) => {
  await setupAdmin(page);
  for (let number = 1; number <= 9; number++) {
    await createBook(page, {
      title: `Book ${number}`,
      seriesName: `Series ${number}`,
      copy: {},
    });
  }
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/library");
  const panel = await openFilters(page);
  await panel.getByRole("button", { name: /^Series/ }).click();
  await panel.getByRole("combobox").fill("Series 3");

  await page.setViewportSize({ width: 1280, height: 800 });
  await expect
    .poll(async () => (await panel.boundingBox())?.width)
    .toBeCloseTo(380, 0);
  await expect(panel.getByRole("combobox")).toHaveValue("Series 3");
});

test("only a phone shows the views as icons alone", async ({ page }) => {
  await seedBooks(page);
  await page.setViewportSize({ width: 800, height: 900 });
  await page.goto("/library");
  const word = page.getByText("Covers", { exact: true });
  await expect(word).toBeVisible();
  expect((await word.boundingBox())?.width).toBeGreaterThan(10);
});

test("the narrow list says where each book stands in its reading", async ({
  page,
}) => {
  const [dune] = await seedBooks(page);
  await setStatus(page.request, dune?.id ?? "", "want");
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/library");
  await page.getByText("List", { exact: true }).click();
  await expect(listed(page).filter({ hasText: "Dune" })).toContainText(
    "Want to read",
    { useInnerText: true },
  );
});
