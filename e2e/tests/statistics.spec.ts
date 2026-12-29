import type { Page } from "@playwright/test";
import { createBook } from "../catalogue.ts";
import {
  createMember,
  december,
  expect,
  setupAdmin,
  stopClock,
  test,
} from "../fixtures.ts";
import {
  addProgress,
  addTimeProgress,
  finishBook,
  rateBook,
  setStatus,
  signIn,
  today,
} from "../reading.ts";

const tile = (page: Page, name: string, value: string) =>
  page
    .getByRole("region", { name, exact: true })
    .getByText(value, { exact: true });

test("statistics for a member and the household", async ({
  page,
  playwright,
  baseURL,
}) => {
  const now = await stopClock(page, december);
  await setupAdmin(page);
  const year = now.getFullYear();
  const owned = await createBook(page, {
    title: "Stoner",
    pageCount: 300,
    copy: {},
  });
  const outside = await createBook(page, {
    title: "Kindred",
    pageCount: 200,
    wantToRead: true,
  });
  const current = await createBook(page, {
    title: "Dune",
    pageCount: 100,
    copy: {},
  });
  await finishBook(page.request, owned.id, `${year}-01-10`);
  await finishBook(page.request, outside.id, `${year}-01-20`);
  await rateBook(page.request, owned.id, 5);
  await rateBook(page.request, outside.id, 4);
  await setStatus(page.request, current.id, "reading", today(now));
  await addProgress(page.request, current.id, `${year}-01-05`, 40);

  const member = await createMember(page);
  const ben = await playwright.request.newContext({ baseURL });
  await signIn(ben, member);
  await finishBook(ben, owned.id, `${year}-02-03`);
  await rateBook(ben, owned.id, 2);
  await ben.dispose();

  await page.goto("/statistics");
  await expect(page.getByText(`What Mara read in ${year}`)).toBeVisible();
  await expect(tile(page, "Books finished", "2")).toBeVisible();
  await expect(tile(page, "Pages read", "540")).toBeVisible();
  await expect(tile(page, "From outside the library", "1")).toBeVisible();
  await expect(tile(page, "Average rating", "4.5")).toBeVisible();

  const perMonth = page.getByRole("region", {
    name: "Books finished per month",
  });
  await perMonth.getByRole("button", { name: "View as table" }).click();
  await expect(perMonth.getByRole("row", { name: "January" })).toContainText(
    "2",
  );

  await page
    .getByRole("group", { name: "Whose reading" })
    .getByRole("button", { name: "Household" })
    .click();
  await expect(
    page.getByText(`What the household read in ${year}`),
  ).toBeVisible();
  await expect(tile(page, "Books finished", "3")).toBeVisible();
  await expect(tile(page, "Pages read", "840")).toBeVisible();
  await expect(tile(page, "Average rating", "3.7")).toBeVisible();
  await expect(perMonth.getByRole("row", { name: "February" })).toContainText(
    "1",
  );
  await expect(
    page.getByRole("region", { name: "Books finished per year" }),
  ).toContainText("All time: 3 books.");
});

// The members come in before "Household" and push it aside, and the browser
// drops a tap whose press and release miss each other.
test("the member switch offers no tap until the members are there", async ({
  page,
}) => {
  await setupAdmin(page);
  await createMember(page);
  const answer = Promise.withResolvers<void>();
  await page.route("**/api/v1/statistics/members", async (route) => {
    await answer.promise;
    await route.continue();
  });
  await page.goto("/statistics");
  const household = page.getByRole("button", {
    name: "Household",
    includeHidden: true,
  });
  const beside = page.getByRole("button", { name: "Next year" });
  const below = page.getByRole("region", {
    name: "Books finished",
    exact: true,
  });
  await expect(below).toBeVisible();
  await expect(household).toBeAttached();
  await expect(household).toBeHidden();
  const before = [await beside.boundingBox(), await below.boundingBox()];

  answer.resolve();
  await expect(household).toBeVisible();
  await expect(
    page.getByRole("group", { name: "Whose reading" }).getByRole("button"),
  ).toHaveText(["Mara", "Ben", "Household"]);
  expect([await beside.boundingBox(), await below.boundingBox()]).toEqual(
    before,
  );
});

test("the household and the year work without the members", async ({
  page,
}) => {
  const year = (await stopClock(page)).getFullYear();
  await setupAdmin(page);
  // Unlike a 5xx, this is not retried.
  await page.route("**/api/v1/statistics/members", (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.goto("/statistics");
  const household = page.getByRole("button", { name: "Household" });
  await household.click();
  await expect(household).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Next year" }).click();
  await expect(
    page.getByText(`What the household read in ${year + 1}`),
  ).toBeVisible();
});

test("time listened shows once there is some", async ({ page }) => {
  const now = await stopClock(page);
  await setupAdmin(page);
  // The entries share a day: dated a day later, a time short of page 40
  // counts nothing.
  const day = today(now);
  const book = await createBook(page, {
    title: "Dune",
    pageCount: 100,
    duration: 36_000_000,
    copy: {},
  });
  await setStatus(page.request, book.id, "reading", day);
  await addProgress(page.request, book.id, day, 40);

  await page.goto("/statistics");
  await expect(tile(page, "Pages read", "40")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Time listened", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "Hours listened per month" }),
  ).toHaveCount(0);

  // Seconds show in the tile, but a chart of nothing but zeros stays away.
  await addTimeProgress(page.request, book.id, day, 8_000);
  await page.reload();
  await expect(tile(page, "Time listened", "0 min")).toBeVisible();
  await expect(
    page.getByRole("region", { name: /listened per month/ }),
  ).toHaveCount(0);

  await addTimeProgress(page.request, book.id, day, 1_800_000);
  await page.reload();
  await expect(tile(page, "Time listened", "30 min")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Minutes listened per month" }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Hours listened per month" }),
  ).toHaveCount(0);

  await addTimeProgress(page.request, book.id, day, 10_800_000);
  await page.reload();
  await expect(tile(page, "Time listened", "3 h 0 min")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Hours listened per month" }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Minutes listened per month" }),
  ).toHaveCount(0);
});

test("a month's bar opens the books finished in it", async ({
  page,
  playwright,
  baseURL,
}) => {
  const now = await stopClock(page, december);
  await setupAdmin(page);
  const year = now.getFullYear();
  const stoner = await createBook(page, {
    title: "Stoner",
    authors: ["John Williams"],
    pageCount: 300,
    copy: {},
  });
  await finishBook(page.request, stoner.id, `${year}-03-15`);
  const member = await createMember(page);
  const ben = await playwright.request.newContext({ baseURL });
  await signIn(ben, member);
  await finishBook(ben, stoner.id, `${year}-03-20`);
  await ben.dispose();

  await page.goto("/statistics");
  const perMonth = page.getByRole("region", {
    name: "Books finished per month",
  });
  await perMonth.getByRole("button", { name: "March: 1 book" }).click();
  const dialog = page.getByRole("dialog", {
    name: `Finished in March ${year}`,
  });
  await expect(dialog.getByRole("listitem")).toHaveCount(1);
  await expect(dialog.getByRole("link", { name: /Stoner/ })).toContainText(
    "John Williams",
  );
  await expect(dialog).not.toContainText("Read by");
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toHaveCount(0);

  // The household lists the book once per reader, with each one's name.
  await page
    .getByRole("group", { name: "Whose reading" })
    .getByRole("button", { name: "Household" })
    .click();
  await perMonth.getByRole("button", { name: "View as table" }).click();
  await perMonth.getByRole("button", { name: "March: 2 books" }).click();
  await expect(dialog.getByRole("listitem")).toHaveCount(2);
  await expect(dialog.getByRole("listitem").first()).toContainText(
    "Read by Ben",
  );
  await expect(dialog.getByRole("listitem").last()).toContainText(
    "Read by Mara",
  );

  await dialog.getByRole("link", { name: /Read by Ben/ }).click();
  await expect(
    page.getByRole("heading", { name: "Stoner", level: 1 }),
  ).toBeVisible();
});

test("every other bar opens the books behind it", async ({ page }) => {
  const now = await stopClock(page, december);
  await setupAdmin(page);
  const year = now.getFullYear();
  const stoner = await createBook(page, {
    title: "Stoner",
    pageCount: 300,
    copy: {},
  });
  const dune = await createBook(page, {
    title: "Dune",
    pageCount: 600,
    duration: 36_000_000,
    copy: {},
  });
  const kindred = await createBook(page, { title: "Kindred", copy: {} });
  await finishBook(page.request, stoner.id, `${year}-03-15`);
  await finishBook(page.request, kindred.id, null);
  await setStatus(page.request, dune.id, "reading", `${year}-03-01`);
  await addProgress(page.request, dune.id, `${year}-03-02`, 60);
  await addTimeProgress(page.request, dune.id, `${year}-03-03`, 7_200_000);

  await page.goto("/statistics");
  const open = async (chart: string, bar: string, title: string) => {
    await page
      .getByRole("region", { name: chart })
      .getByRole("button", { name: bar })
      .click();
    const dialog = page.getByRole("dialog", { name: title });
    await expect(dialog).toBeVisible();
    return {
      shows: (books: RegExp[]) =>
        expect(dialog.getByRole("listitem")).toHaveText(books),
      close: async () => {
        await dialog.getByRole("button", { name: "Close" }).click();
        await expect(dialog).toHaveCount(0);
      },
    };
  };

  const pages = await open(
    "Pages read per month",
    "March: 360 pages",
    `Read in March ${year}`,
  );
  await pages.shows([/Stoner.*300 pages/, /Dune.*60 pages/]);
  await pages.close();
  const time = await open(
    "Minutes listened per month",
    "March: 1 h 0 min",
    `Listened to in March ${year}`,
  );
  await time.shows([/Dune.*1 h 0 min/]);
  await time.close();
  const inYear = await open(
    "Books finished per year",
    `${year}: 1 book`,
    `Finished in ${year}`,
  );
  await inYear.shows([/Stoner/]);
  await inYear.close();
  const undated = await open(
    "Books finished per year",
    "No date: 1 book",
    "Finished without a date",
  );
  await undated.shows([/Kindred/]);
  await undated.close();
  const genre = await open(
    "By genre",
    "No genre: 1 book",
    `No genre, finished in ${year}`,
  );
  await genre.shows([/Stoner/]);
});

test("books by format", async ({ page }) => {
  const now = await stopClock(page, december);
  await setupAdmin(page);
  const year = now.getFullYear();
  const stoner = await createBook(page, { title: "Stoner", copy: {} });
  const solaris = await createBook(page, {
    title: "Solaris",
    wantToRead: true,
  });
  // Neither owned nor borrowed: nothing tells its format.
  const kindred = await createBook(page, {
    title: "Kindred",
    wantToRead: true,
  });
  await finishBook(page.request, stoner.id, `${year}-03-15`);
  await finishBook(page.request, solaris.id, `${year}-03-16`);
  await rateBook(page.request, solaris.id, null, null, "ebook");
  await finishBook(page.request, kindred.id, `${year}-03-17`);
  const earlier = await createBook(page, {
    title: "Emma",
    wantToRead: true,
  });
  await finishBook(page.request, earlier.id, `${year - 1}-05-05`);

  await page.goto("/statistics");
  const card = page.getByRole("region", { name: "By format" });
  const rows = card.getByRole("button");
  await expect(rows).toHaveText(["Print", "E-book", "Not specified"]);
  for (const name of ["Print", "E-book", "Not specified"]) {
    await expect(
      card.getByRole("button", { name: `${name}: 1 book` }),
    ).toBeVisible();
  }

  await card.getByRole("button", { name: "E-book: 1 book" }).click();
  const ebooks = page.getByRole("dialog", {
    name: `E-book, finished in ${year}`,
  });
  await expect(ebooks.getByRole("listitem")).toHaveText([/Solaris/]);
  await expect(ebooks.getByRole("img", { name: "E-book" })).toHaveCount(0);
  await ebooks.getByRole("button", { name: "Close" }).click();
  await expect(ebooks).toHaveCount(0);

  await page
    .getByRole("region", { name: "Books finished per month" })
    .getByRole("button", { name: "March: 3 books" })
    .click();
  const march = page.getByRole("dialog", { name: `Finished in March ${year}` });
  const item = (title: string) =>
    march.getByRole("listitem").filter({ hasText: title });
  await expect(
    item("Stoner").getByRole("img", { name: "Print" }),
  ).toBeVisible();
  await expect(
    item("Kindred").getByRole("img", { name: /Print|E-book|Audiobook/ }),
  ).toHaveCount(0);
  await march.getByRole("button", { name: "Close" }).click();
  await expect(march).toHaveCount(0);

  await page.getByRole("button", { name: "Previous year" }).click();
  await expect(page.getByText(`What Mara read in ${year - 1}`)).toBeVisible();
  await expect(page.getByRole("region", { name: "By genre" })).toContainText(
    "No genre",
  );
  await expect(card).toHaveCount(0);
});

const box = async (page: Page, name: string) => {
  const found = await page
    .getByRole("region", { name, exact: true })
    .boundingBox();
  if (!found) throw new Error(`no box for ${name}`);
  return found;
};

async function finishRatedBook(page: Page, title: string, day: string) {
  const book = await createBook(page, { title, pageCount: 100, copy: {} });
  await finishBook(page.request, book.id, day);
  await rateBook(page.request, book.id, 4);
}

test("five tiles share a row on a wide window", async ({ page, isMobile }) => {
  test.skip(isMobile, "the wide layout is the desktop's");
  await page.setViewportSize({ width: 1440, height: 900 });
  const day = today(await stopClock(page));
  await setupAdmin(page);
  await finishRatedBook(page, "Stoner", day);
  const audio = await createBook(page, {
    title: "Dune",
    pageCount: 100,
    duration: 36_000_000,
    copy: {},
  });
  await setStatus(page.request, audio.id, "reading", day);
  await addTimeProgress(page.request, audio.id, day, 1_800_000);

  await page.goto("/statistics");
  await expect(tile(page, "Time listened", "30 min")).toBeVisible();
  await expect(tile(page, "Average rating", "4")).toBeVisible();
  const tops = await Promise.all(
    [
      "Books finished",
      "Pages read",
      "Time listened",
      "From outside the library",
      "Average rating",
    ].map(async (name) => (await box(page, name)).y),
  );
  expect(new Set(tops.map(Math.round)).size).toBe(1);
});

test("an odd last tile spans the phone's grid", async ({ page, isMobile }) => {
  test.skip(!isMobile, "two columns are the phone's");
  const day = today(await stopClock(page));
  await setupAdmin(page);
  await finishRatedBook(page, "Stoner", day);

  // Five tiles: ratings but no listening.
  await page.goto("/statistics");
  await expect(tile(page, "Average rating", "4")).toBeVisible();
  const books = await box(page, "Books finished");
  const pages = await box(page, "Pages read");
  const rating = await box(page, "Average rating");
  expect(rating.x).toBeCloseTo(books.x, 0);
  expect(rating.x + rating.width).toBeCloseTo(pages.x + pages.width, 0);

  // Seven tiles: listening adds two.
  const audio = await createBook(page, {
    title: "Dune",
    pageCount: 100,
    duration: 36_000_000,
    copy: {},
  });
  await setStatus(page.request, audio.id, "reading", day);
  await addTimeProgress(page.request, audio.id, day, 1_800_000);
  await page.reload();
  await expect(tile(page, "Time listened", "30 min")).toBeVisible();
  const seven = await box(page, "Average rating");
  expect(seven.width).toBeCloseTo(rating.width, 0);
});

test("yearly reading goal on Statistics and Reading", async ({ page }) => {
  const now = await stopClock(page);
  await setupAdmin(page);
  await createMember(page);
  const year = now.getFullYear();
  const book = await createBook(page, {
    title: "Stoner",
    pageCount: 300,
    copy: {},
  });
  await finishBook(page.request, book.id, today(now));

  // Reading page shows the prompt when no goal is set yet.
  await page.goto("/reading");
  await expect(
    page.getByRole("button", { name: `Set a ${year} reading goal` }),
  ).toBeVisible();

  // Set a books + pages goal on Statistics.
  await page.goto("/statistics");
  const goalRegion = page.getByRole("region", { name: "Reading goal" });
  await goalRegion.getByRole("button", { name: "Set goal" }).click();
  const dialog = page.getByRole("dialog", {
    name: `Reading goal for ${year}`,
  });
  await dialog.getByLabel("Books").fill("12");
  await dialog.getByLabel("Pages").fill("3000");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  await expect(goalRegion).toContainText("1 of 12 books");
  await expect(goalRegion).toContainText("300 of 3,000 pages");

  // Household view shows Mara's goal, and not Ben's (unset).
  await page
    .getByRole("group", { name: "Whose reading" })
    .getByRole("button", { name: "Household" })
    .click();
  const householdGoals = page.getByRole("region", { name: "Reading goals" });
  await expect(householdGoals).toContainText("Mara");
  await expect(householdGoals).toContainText("1 of 12 books");
  await expect(householdGoals).not.toContainText("Ben");

  // Reading page shows the compact goal line and allows editing/removing.
  await page.goto("/reading");
  await expect(page.getByText(/1 of 12 books/)).toBeVisible();
  await page.getByRole("button", { name: "Edit goal" }).click();
  const editDialog = page.getByRole("dialog", {
    name: `Reading goal for ${year}`,
  });
  await editDialog.getByRole("button", { name: "Remove goal" }).click();
  await expect(editDialog).toBeHidden();
  await expect(
    page.getByRole("button", { name: `Set a ${year} reading goal` }),
  ).toBeVisible();
});
