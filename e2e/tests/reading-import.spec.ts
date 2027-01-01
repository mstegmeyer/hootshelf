import type { Page } from "@playwright/test";
import { december, expect, setupAdmin, stopClock, test } from "../fixtures.ts";
import { toasts } from "../toast.ts";

const goodreadsHeader =
  "Book Id,Title,Author,Author l-f,Additional Authors,ISBN,ISBN13,My Rating,Average Rating,Publisher,Binding,Number of Pages,Year Published,Original Publication Year,Date Read,Date Added,Bookshelves,Bookshelves with positions,Exclusive Shelf,My Review,Spoiler,Private Notes,Read Count,Owned Copies";

const row = (
  id: number,
  title: string,
  { read = "2024/02/15", review = "", isbn = "" } = {},
) =>
  `${id},"${title}",Frank Herbert,"Herbert, Frank",,="",="${isbn}",5,4.25,Ace,Paperback,688,1990,1965,${read},2024/02/01,,,read,"${review}",,,,1,0`;

const upload = (page: Page, rows: string[]) =>
  page.locator('input[type="file"]').setInputFiles({
    name: "goodreads_library_export.csv",
    mimeType: "text/csv",
    buffer: Buffer.from([goodreadsHeader, ...rows].join("\n"), "utf8"),
  });

/** Leaves every row waiting for the catalogues, which counts as ready. */
const silenceCatalogues = (page: Page) =>
  page.route("**/api/v1/imports/reading/*/lookup", () => {});

const group = (page: Page, name: RegExp | string) =>
  page.getByRole("region", { name });

test("importing a Goodreads CSV adds books and ends in the Journal", async ({
  page,
}) => {
  const now = await stopClock(page, december);
  await setupAdmin(page);
  const year = now.getFullYear();

  // Open from the settings.
  await page.goto("/settings/import-export");
  await page.getByRole("link", { name: "Choose the file" }).click();
  await expect(
    page.getByRole("heading", { name: "Import reading history" }),
  ).toBeVisible();

  await upload(page, [
    row(1, "Dune", { read: `${year}/02/15`, isbn: "9780441013593" }),
    row(2, "The Unwritten Book", { read: `${year}/03/01` }),
  ]);
  await expect(page.getByText("Goodreads export")).toBeVisible();

  // No catalogue knows them: they are taken without details.
  await page.getByRole("button", { name: "Add all 2 without details" }).click();
  await page.getByRole("button", { name: "Import 2 reads" }).click();
  await expect(
    page.getByRole("heading", { name: "2 reads imported" }),
  ).toBeFocused();

  await page.getByRole("link", { name: "Open the Journal" }).click();
  await expect(page).toHaveURL(/\/journal/);
  await expect(page.getByText("The Unwritten Book").first()).toBeVisible();
});

test("the preview sorts the rows into groups and fits on a narrow window", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/settings/reading-import");
  const rows = [
    row(1, "Unknown One"),
    row(2, ""),
    row(3, "Unknown Two"),
    row(4, "Unknown Three", { read: "31/02/2024" }),
    row(5, "Twice Told", { read: "2023/05/01" }),
    row(6, "Twice Told", { read: "2024/05/01" }),
  ];
  await upload(page, rows);

  const decisions = group(page, /need a decision/);
  await expect(
    decisions.getByRole("heading", { name: "4 need a decision." }),
  ).toBeVisible();
  const problems = group(page, /cannot be read/);
  await expect(
    problems.getByText("1 row in the file has no title and was left out."),
  ).toBeVisible();
  await expect(
    problems.getByText("Line 4 · Date could not be read"),
  ).toBeVisible();
  const fits = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
  await expect.poll(fits).toBe(true);
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect.poll(fits).toBe(true);

  // A book that stands twice: both reads.
  await decisions
    .getByRole("listitem", { name: "Twice Told" })
    .getByRole("button", { name: "Both" })
    .click();
  await expect(
    page.getByRole("button", { name: "Import 2 reads" }),
  ).toBeVisible();
  // The focus goes on to a row that still waits.
  await expect(decisions.locator("[data-decision] button:focus")).toHaveCount(
    1,
  );

  await decisions
    .getByRole("listitem", { name: "Unknown One" })
    .getByRole("button", { name: "Leave it out" })
    .click();
  await toasts(page).getByRole("button", { name: "Undo" }).click();
  await expect(
    decisions.getByRole("listitem", { name: "Unknown One" }),
  ).toBeVisible();

  await decisions
    .getByRole("button", { name: "Add all 3 without details" })
    .click();
  await page.getByRole("button", { name: "Import 5 reads" }).click();
  await expect(
    page.getByRole("heading", { name: "5 reads imported" }),
  ).toBeVisible();

  // The same file again: nothing is brought in twice.
  await page.getByRole("button", { name: "Choose another file" }).click();
  await upload(page, rows);
  await expect(
    page.getByRole("heading", { name: "5 are in your history already." }),
  ).toBeVisible();
});

test("a long list is drawn in parts and its choices survive a reload", async ({
  page,
}) => {
  await setupAdmin(page);
  await silenceCatalogues(page);
  await page.goto("/settings/reading-import");
  await upload(
    page,
    Array.from({ length: 60 }, (_, i) => row(i + 1, `Book ${i + 1}`)),
  );
  const ready = group(page, /ready/);
  await expect(ready.getByRole("listitem")).toHaveCount(0);
  await ready.getByRole("button", { name: "Show the list" }).click();
  await expect(
    ready.getByRole("button", { name: /^Leave it out/ }),
  ).toHaveCount(50);
  await ready.getByRole("button", { name: "Show more" }).click();
  await expect(
    ready.getByRole("button", { name: /^Leave it out/ }),
  ).toHaveCount(60);

  await ready
    .getByRole("button", { name: "Leave it out: Book 2", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Import 59 reads" }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Import 59 reads" }),
  ).toBeVisible();
});

test("a preview survives an outage while it is loaded again", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/reading-import");
  await upload(page, [row(1, "Dune")]);
  await expect(page.getByText("Goodreads export")).toBeVisible();

  const preview = "**/api/v1/imports/reading/*";
  await page.route(preview, (route) => route.fulfill({ status: 503 }));
  await page.reload();
  const retry = page.getByRole("button", { name: "Try again" });
  await expect(retry).toBeVisible();

  await page.unroute(preview);
  await retry.click();
  await expect(page.getByText("Goodreads export")).toBeVisible();
});

test("the import keeps the focus and takes no other choice while it runs", async ({
  page,
}) => {
  await setupAdmin(page);
  await silenceCatalogues(page);
  const reading = Promise.withResolvers<void>();
  const saving = Promise.withResolvers<void>();
  await page.route("**/api/v1/imports/reading", async (route) => {
    await reading.promise;
    await route.continue();
  });
  let applied = 0;
  await page.route("**/api/v1/imports/reading/*/apply", async (route) => {
    applied += 1;
    await saving.promise;
    await route.continue();
  });
  await page.goto("/reading-import");
  const choose = page.getByRole("button", { name: "Choose CSV file" });
  await choose.focus();
  await upload(page, [row(1, "Dune")]);
  await expect(choose).toHaveAttribute("aria-busy", "true");
  await expect(choose).toBeFocused();
  await expect(
    page.getByText("Reading CSV and matching with your library…"),
  ).toBeVisible();
  reading.resolve();

  await page.getByRole("button", { name: "Show the list" }).click();
  const leaveOut = page.getByRole("button", { name: "Leave it out: Dune" });
  const start = page.getByRole("button", { name: "Import 1 read" });
  await start.press("Enter");
  await expect(start).toHaveAttribute("aria-busy", "true");
  await expect(start).toBeFocused();
  await page.keyboard.press("Enter");
  const discard = page.getByRole("button", { name: "Start over" });
  await expect(discard).toHaveAttribute("aria-disabled", "true");
  await expect(discard).not.toHaveAttribute("aria-busy");
  await leaveOut.click();
  await expect(leaveOut).toBeVisible();

  saving.resolve();
  await expect(
    page.getByRole("heading", { name: "1 read imported" }),
  ).toBeVisible();
  expect(applied).toBe(1);
});
