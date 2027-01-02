import { december, expect, setupAdmin, stopClock, test } from "../fixtures.ts";

const goodreadsHeader =
  "Book Id,Title,Author,Author l-f,Additional Authors,ISBN,ISBN13,My Rating,Average Rating,Publisher,Binding,Number of Pages,Year Published,Original Publication Year,Date Read,Date Added,Bookshelves,Bookshelves with positions,Exclusive Shelf,My Review,Spoiler,Private Notes,Read Count,Owned Copies";

test("importing a Goodreads CSV adds books to Reading and Statistics", async ({
  page,
}) => {
  const now = await stopClock(page, december);
  await setupAdmin(page);

  const year = now.getFullYear();
  const csv = [
    goodreadsHeader,
    `1,"Dune",Frank Herbert,"Herbert, Frank",,="0441013597",="9780441013593",5,4.25,Ace,Paperback,688,1990,1965,${year}/02/15,${year}/02/01,,,read,"Unforgettable desert epic",,,,1,0`,
    `2,"Piranesi",Susanna Clarke,"Clarke, Susanna",,="",="",0,4.20,Bloomsbury,Hardcover,272,2020,2020,,${year}/03/01,,,currently-reading,"",,,,0,0`,
  ].join("\n");

  // Open from the settings.
  await page.goto("/settings/import-export");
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

test("the preview reports skipped, repeated and unreadable rows and fits at 1024 px", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.setViewportSize({ width: 1024, height: 768 });

  const csv = [
    goodreadsHeader,
    `1,"Dune",Frank Herbert,"Herbert, Frank",,="",="9780441013593",5,4.25,Ace,Paperback,688,1990,1965,2024/02/15,2024/02/01,,,read,"",,,,1,0`,
    `2,"",Nobody,"Nobody",,="",="",0,4.20,X,Hardcover,100,2020,2020,2024/03/01,2024/03/01,,,read,"",,,,1,0`,
    `3,"Dune",Frank Herbert,"Herbert, Frank",,="",="9780441013593",3,4.25,Ace,Paperback,688,1990,1965,31/02/2024,2024/02/01,,,read,"",,,,1,0`,
  ].join("\n");

  await page.goto("/settings/import-export");
  await page.getByRole("link", { name: "Import reading history" }).click();
  await expect(
    page.getByRole("heading", { name: "Import reading history" }),
  ).toBeVisible();

  await page.locator('input[type="file"]').setInputFiles({
    name: "goodreads_library_export.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv, "utf8"),
  });

  await expect(
    page.getByText("1 row in the file has no title and was left out."),
  ).toBeVisible();
  await expect(
    page.getByText("1 book appears more than once in the file."),
  ).toBeVisible();
  await expect(
    page.getByText(
      "1 entry has a date, page count or rating that could not be read.",
    ),
  ).toBeVisible();
  await expect(page.getByText("Same book as line 1 of the file")).toBeVisible();
  await expect(page.getByText("Date could not be read")).toBeVisible();

  const action = page.getByRole("combobox", { name: /What to do with/ }).last();
  await expect(action).toBeVisible();
  const box = await action.boundingBox();
  const viewport = page.viewportSize();
  expect(box && viewport && box.x + box.width <= viewport.width).toBe(true);
});

test("a preview survives an outage while it is loaded again", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/reading-import");
  await page.locator('input[type="file"]').setInputFiles({
    name: "goodreads_library_export.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      [
        goodreadsHeader,
        `1,"Dune",Frank Herbert,"Herbert, Frank",,="",="9780441013593",5,4.25,Ace,Paperback,688,1990,1965,2024/02/15,2024/02/01,,,read,"",,,,1,0`,
      ].join("\n"),
      "utf8",
    ),
  });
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
  await page.locator('input[type="file"]').setInputFiles({
    name: "goodreads_library_export.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      [
        goodreadsHeader,
        `1,"Dune",Frank Herbert,"Herbert, Frank",,="",="9780441013593",5,4.25,Ace,Paperback,688,1990,1965,2024/02/15,2024/02/01,,,read,"",,,,1,0`,
      ].join("\n"),
      "utf8",
    ),
  });
  await expect(choose).toHaveAttribute("aria-busy", "true");
  await expect(choose).toBeFocused();
  await expect(
    page.getByText("Reading CSV and matching with your library…"),
  ).toBeVisible();
  reading.resolve();

  const start = page.getByRole("button", { name: "Import 1 entry" });
  await start.press("Enter");
  await expect(start).toHaveAttribute("aria-busy", "true");
  await expect(start).toBeFocused();
  await page.keyboard.press("Enter");
  const discard = page.getByRole("button", { name: "Start over" });
  await expect(discard).toHaveAttribute("aria-disabled", "true");
  await expect(discard).not.toHaveAttribute("aria-busy");
  const action = page.getByRole("combobox", { name: /What to do with/ });
  const chosen = await action.inputValue();
  await action.focus();
  await expect(action).toBeFocused();
  // As a phone's own list does, which nothing keeps shut.
  await action.evaluate((select: HTMLSelectElement) => {
    select.value = "skip";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect(action).toHaveValue(chosen);

  saving.resolve();
  await expect(
    page.getByText(
      "Imported 1 reading entries (1 new books added, 0 skipped).",
    ),
  ).toBeVisible();
  expect(applied).toBe(1);
});
