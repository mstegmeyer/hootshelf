import type { Page } from "@playwright/test";
import { createBook } from "../catalogue.ts";
import {
  createMember,
  december,
  expect,
  openAccountMenu,
  setupAdmin,
  stopClock,
  test,
} from "../fixtures.ts";
import {
  addProgress,
  dragEdge,
  finishBook,
  moment,
  notFinished,
  rateBook,
  setStatus,
  signIn,
  today,
} from "../reading.ts";
import { toasts } from "../toast.ts";

/** On the phone the sections are tabs; on the desktop they are all shown. */
async function openTab(page: Page, isMobile: boolean, name: string) {
  if (!isMobile) return;
  await page
    .getByRole("group", { name: "Reading lists" })
    .getByRole("button", { name, exact: true })
    .click();
}

test("the Reading page sections", async ({ page, isMobile }) => {
  const now = await stopClock(page, december);
  await setupAdmin(page);
  const year = now.getFullYear();
  const current = await createBook(page, {
    title: "Middlemarch",
    authors: ["George Eliot"],
    pageCount: 800,
    copy: {},
  });
  await setStatus(page.request, current.id, "reading", today(now));
  await addProgress(page.request, current.id, today(now), 200);
  const wanted = await createBook(page, { title: "Solaris", copy: {} });
  await setStatus(page.request, wanted.id, "want");
  const wished = await createBook(page, {
    title: "Kindred",
    authors: ["Octavia E. Butler"],
    wantToRead: true,
  });
  await setStatus(page.request, wished.id, "want");
  const finished = await createBook(page, {
    title: "Stoner",
    pageCount: 288,
    copy: {},
  });
  await finishBook(page.request, finished.id, `${year}-01-09`);
  const outside = await createBook(page, { title: "Gilead", wantToRead: true });
  await finishBook(page.request, outside.id, null);

  await page.goto("/reading");
  await expect(
    page.getByText(`Mara · 1 book finished in ${year}`),
  ).toBeVisible();

  const reading = page.getByRole("region", { name: "Currently reading" });
  await expect(reading).toContainText("Middlemarch");
  await expect(reading).toContainText("Page 200 of 800");
  await openTab(page, isMobile, "Want to read");
  const want = page.getByRole("region", { name: "Want to read" });
  await expect(want).toContainText("1 book within reach");
  await expect(want.getByRole("link", { name: /Solaris/ })).toBeVisible();
  const wishlist = page.getByRole("region", { name: "Wishlist" });
  await expect(wishlist).toContainText("1 book you do not own yet");
  await expect(wishlist.getByRole("link", { name: /Kindred/ })).toBeVisible();

  await openTab(page, isMobile, "Finished");
  const table = page.getByRole("table", { name: "Finished" });
  await expect(
    table.getByRole("columnheader", { name: "Library" }),
  ).toBeVisible();
  await expect(table.getByRole("row", { name: /Stoner/ })).toContainText(
    "In the library",
  );
  await page.getByRole("combobox", { name: "Year" }).selectOption("undated");
  await expect(table.getByRole("row", { name: /Gilead/ })).toContainText(
    "Not in the library",
  );
});

test("borrowed books say who they are borrowed from", async ({
  page,
  isMobile,
}) => {
  await setupAdmin(page);
  const borrowed = {
    borrowedFrom: { name: "Sophie" },
    borrowedOn: "2026-10-28",
  };
  const current = await createBook(page, {
    title: "Buddenbrooks",
    ...borrowed,
  });
  await setStatus(page.request, current.id, "reading");
  const finished = await createBook(page, {
    title: "Lolly Willowes",
    ...borrowed,
  });
  await finishBook(page.request, finished.id, null);

  await page.goto("/reading");
  await expect(
    page.getByRole("region", { name: "Currently reading" }),
  ).toContainText("Borrowed from Sophie");

  await openTab(page, isMobile, "Finished");
  await page.getByRole("combobox", { name: "Year" }).selectOption("undated");
  await expect(
    page
      .getByRole("table", { name: "Finished" })
      .getByRole("row", { name: /Lolly Willowes/ }),
  ).toContainText("Borrowed from Sophie");
});

test("abandoning a book and picking it up again", async ({
  page,
  isMobile,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Ulysses",
    pageCount: 732,
    copy: {},
  });
  await setStatus(page.request, book.id, "reading");
  await addProgress(page.request, book.id, today(), 148);
  await page.goto(`/books/${book.id}`);
  await page
    .getByRole("group", { name: "Reading status" })
    .getByRole("button", { name: "Abandoned" })
    .click();
  await expect(
    page.getByRole("region", { name: "Reading", exact: true }),
  ).toContainText("Stopped on");

  await page.goto("/reading");
  await openTab(page, isMobile, "Abandoned");
  const row = page
    .getByRole("table", { name: "Abandoned" })
    .getByRole("row", { name: /Ulysses/ });
  await expect(row).toContainText("Page 148 of 732");
  await row.getByRole("button", { name: "Pick up again" }).click();
  await expect(
    page.getByText("You have not abandoned any books."),
  ).toBeVisible();

  await openTab(page, isMobile, "Reading");
  await expect(
    page.getByRole("region", { name: "Currently reading" }),
  ).toContainText("Page 148 of 732");
});

// What comes in above the tabs and the lists would push them away from under a
// finger, and the browser drops a tap whose press and release miss each other.
for (const { late, early } of [
  { late: "statistics", early: /^Mara · 0 books finished/ },
  { late: "reading/finished", early: /^Set a \d+ reading goal$/ },
]) {
  test(`the Reading page offers no tap until ${late} is there`, async ({
    page,
  }) => {
    await setupAdmin(page);
    const answer = Promise.withResolvers<void>();
    await page.route(`**/api/v1/${late}?*`, async (route) => {
      await answer.promise;
      await route.continue();
    });
    await page.goto("/reading");
    // Found by its text, which unlike a role also finds what is not shown.
    const list = page.getByText("You are not reading anything");
    const goal = page.getByText(/^Set a \d+ reading goal$/);
    await expect(page.getByText(early)).toBeAttached();
    await expect(list).toBeAttached();
    await expect(goal).toBeHidden();
    await expect(list).toBeHidden();

    answer.resolve();
    await expect(goal).toBeVisible();
    await expect(list).toBeVisible();
  });
}

test("the Reading page does not wait for statistics that fail", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.route("**/api/v1/statistics?*", (route) =>
    route.fulfill({ status: 503 }),
  );
  await page.goto("/reading");
  // Well before the last of the retries.
  await expect(addTo(page, "Currently reading")).toBeVisible({
    timeout: 3000,
  });
});

test("finishing a book from its card can be undone", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Middlemarch",
    pageCount: 800,
    copy: {},
  });
  await setStatus(page.request, book.id, "reading");
  await addProgress(page.request, book.id, today(), 160);
  await page.goto("/reading");
  const reading = page.getByRole("region", { name: "Currently reading" });
  await expect(reading).toContainText("Page 160 of 800");

  await reading.getByRole("button", { name: "Finished", exact: true }).click();
  await expect(moment(page, "Middlemarch")).toBeVisible();
  // Behind the window, which hides the page from a reader.
  await expect(
    page.getByRole("region", {
      name: "Currently reading",
      includeHidden: true,
    }),
  ).not.toContainText("Middlemarch");

  await notFinished(page, "Middlemarch");
  await expect(reading).toContainText("Middlemarch");
  await expect(reading).toContainText("Page 160 of 800");
  const year = new Date().getFullYear();
  const statistics = await page.request.get(
    `/api/v1/statistics?year=${year}&today=${today()}`,
  );
  expect((await statistics.json()).allTime).toBe(0);
});

test("the page is dragged and typed on its card", async ({ page }) => {
  await setupAdmin(page);
  for (const title of ["Middlemarch", "Emma"]) {
    const book = await createBook(page, { title, pageCount: 100, copy: {} });
    await setStatus(page.request, book.id, "reading", "2026-01-01");
    await addProgress(page.request, book.id, today(), 25);
  }
  await page.goto("/reading");
  const reading = page.getByRole("region", { name: "Currently reading" });
  const cardOf = (title: string) =>
    reading.getByRole("listitem").filter({ hasText: title });
  const card = cardOf("Emma");
  const undo = card.getByRole("button", { name: "Undo" });

  await dragEdge(card.getByRole("slider", { name: "Page: Emma" }), 0.25);
  await expect(card).toContainText("Page 50 of 100");
  await expect(card).toContainText("50%");
  await undo.click();
  await expect(card).toContainText("Page 25 of 100");

  await card.getByRole("button", { name: /^I am on page/ }).click();
  await page.keyboard.type("40");
  await page.keyboard.press("Enter");
  // Not the undo from before, which is on its way out.
  await expect(card.getByRole("status")).toHaveText("Saved");
  await expect(undo).toBeVisible();
  await expect(card).toContainText("Page 40 of 100");
  await expect(cardOf("Middlemarch")).toContainText("Page 25 of 100");

  // Once its undo is over, that entry from today stays.
  await expect(undo).toBeHidden({ timeout: 10_000 });
  await dragEdge(card.getByRole("slider"), -0.1);
  const dialog = page.getByRole("dialog", { name: "Update progress" });
  await expect(dialog).toContainText("Emma");
  await expect(dialog.getByLabel("I am on page")).toHaveValue("30");
  await expect(dialog).toContainText(/Page 40 of 100 on .* stays/);
});

test("finishing on the card right after a drag keeps its own message", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Emma",
    pageCount: 100,
    copy: {},
  });
  await setStatus(page.request, book.id, "reading", "2026-01-01");
  await page.goto("/reading");
  const reading = page.getByRole("region", { name: "Currently reading" });
  await dragEdge(reading.getByRole("slider"), 1);
  await expect(reading.getByRole("button", { name: "Undo" })).toBeVisible();
  await reading.getByRole("button", { name: "Finished", exact: true }).click();
  await expect(moment(page, "Emma")).toBeVisible();
  await expect(reading.getByRole("slider")).toHaveCount(0);
  await expect(toasts(page)).not.toContainText("Page 99");
});

test("the Finished list shows the rating", async ({ page, isMobile }) => {
  const now = await stopClock(page);
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await finishBook(page.request, book.id, today(now));
  const rated = await page.request.put(
    `/api/v1/reading/books/${book.id}/review`,
    { data: { rating: 3, note: null } },
  );
  expect(rated.status()).toBe(200);
  await page.goto("/reading");
  await openTab(page, isMobile, "Finished");
  await expect(
    page
      .getByRole("table", { name: "Finished" })
      .getByRole("img", { name: "3 of 5 stars" }),
  ).toBeVisible();
});

test("a failed finish says so", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Middlemarch",
    pageCount: 800,
    copy: {},
  });
  await setStatus(page.request, book.id, "reading");
  await addProgress(page.request, book.id, today(), 160);
  await page.route("**/api/v1/reading/books/*/finish", (route) =>
    route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({
        error: { code: "internal_error", message: "Something broke" },
      }),
    }),
  );
  await page.goto("/reading");
  const reading = page.getByRole("region", { name: "Currently reading" });

  await reading.getByRole("button", { name: "Finished", exact: true }).click();
  await expect(toasts(page).locator(".bg-danger")).toContainText(
    "Something went wrong. Please try again.",
  );
  await expect(reading).toContainText("Middlemarch");
});

test("Reading now says when it cannot be loaded", async ({ page }) => {
  await setupAdmin(page);
  const current = "**/api/v1/reading/household/current";
  await page.route(current, (route) => route.fulfill({ status: 503 }));
  await page.goto("/household");

  const retry = page.getByRole("button", { name: "Try again" });
  // The request is retried a few times before it counts as failed.
  await expect(retry).toBeVisible({ timeout: 15_000 });

  await page.unroute(current);
  await retry.click();
  await expect(retry).toBeHidden();
});

test("the Household page shows what other members are reading and finished", async ({
  page,
  isMobile,
  playwright,
  baseURL,
}) => {
  await setupAdmin(page);
  const dune = await createBook(page, { title: "Dune", copy: {} });
  const hobbit = await createBook(page, { title: "The Hobbit", copy: {} });

  // Navigation entry is hidden in a one-person household
  await page.goto("/reading");
  await expect(
    page.getByRole("region", { name: "Currently reading" }),
  ).toBeVisible();
  if (isMobile) {
    await openAccountMenu(page);
    await expect(page.getByRole("menuitem", { name: "Household" })).toHaveCount(
      0,
    );
    await page.keyboard.press("Escape");
  } else {
    await expect(
      page.getByRole("link", { name: "Household" }),
    ).not.toBeVisible();
  }

  // Once another member exists and reads, Household appears in navigation
  const member = await createMember(page);
  const ben = await playwright.request.newContext({ baseURL });
  await signIn(ben, member);
  await setStatus(ben, hobbit.id, "reading");
  await finishBook(ben, dune.id, today());
  await rateBook(ben, dune.id, 5, "Unforgettable desert epic.");
  await ben.dispose();

  await page.reload();
  if (isMobile) {
    await openAccountMenu(page);
    await page.getByRole("menuitem", { name: "Household" }).click();
  } else {
    await page.getByRole("link", { name: "Household" }).click();
  }
  await expect(page).toHaveURL(/\/household$/);
  await expect(page.getByRole("heading", { name: "Household" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Reading now" })).toContainText(
    "The Hobbit",
  );
  const activity = page.getByRole("list", { name: "Recent activity" });
  await expect(activity).toContainText("Ben finished Dune");
  await expect(
    activity.getByRole("img", { name: "5 of 5 stars" }),
  ).toBeVisible();
  await expect(activity).toContainText("Unforgettable desert epic.");
  await expect(activity).toContainText(/You added .* and .*/);
});

/** The "Add a book" button on a section's heading. */
const addTo = (page: Page, section: string) =>
  page
    .getByRole("region", { name: section, exact: true })
    .getByRole("link", { name: "Add a book" });

const addDialog = (page: Page) =>
  page.getByRole("dialog", { name: "Add a book" });

async function lookUp(page: Page, isbn: string) {
  const dialog = addDialog(page);
  await dialog
    .getByRole("searchbox", { name: "Title, author or ISBN" })
    .fill(isbn);
  await dialog.getByRole("button", { name: "Search", exact: true }).click();
  await expect(dialog).toContainText("Fantastic Mr. Fox");
}

test("a book added under Currently reading is being read", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/reading");
  const reading = page.getByRole("region", { name: "Currently reading" });
  await expect(reading).toContainText("You are not reading anything");

  await addTo(page, "Currently reading").click();
  const dialog = addDialog(page);
  await dialog.getByRole("tab", { name: "Enter by hand" }).click();
  await expect(dialog.getByRole("radio", { name: /^Borrowed/ })).toBeChecked();
  await expect(dialog).toContainText("Starts as “Reading” today.");
  await dialog.getByLabel("Title", { exact: true }).fill("Field Notes");
  await dialog.getByRole("radio", { name: "In our library" }).check();
  await dialog.getByRole("button", { name: "Add", exact: true }).click();

  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/reading$/);
  await expect(reading).toContainText("Field Notes");
  await expect(
    reading.getByRole("button", { name: "Update progress" }),
  ).toBeVisible();
});

test("a wanted book added under Currently reading is started", async ({
  page,
}) => {
  await setupAdmin(page);
  await createBook(page, {
    title: "Fantastic Mr. Fox",
    isbns: ["9780140328721"],
    wantToRead: true,
  });
  await page.goto("/reading");
  await addTo(page, "Currently reading").click();
  await lookUp(page, "9780140328721");
  const dialog = addDialog(page);
  await dialog.getByRole("radio", { name: /reading list/i }).check();
  await expect(dialog).toContainText("Starts as “Reading” today.");
  await dialog.getByRole("button", { name: "Add to this book" }).click();

  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("region", { name: "Currently reading" }),
  ).toContainText("Fantastic Mr. Fox");
});

test("a finished book added under Currently reading stays finished", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Fantastic Mr. Fox",
    isbns: ["9780140328721"],
    copy: {},
  });
  await finishBook(page.request, book.id, null);
  await page.goto("/reading");
  await addTo(page, "Currently reading").click();
  await lookUp(page, "9780140328721");
  const dialog = addDialog(page);
  await dialog.getByRole("radio", { name: "In our library" }).check();
  await expect(dialog).not.toContainText("Starts as “Reading” today.");
  await dialog.getByRole("button", { name: "Add another copy" }).click();

  await expect(toasts(page)).toContainText("already has a reading status");
  await expect(
    page.getByRole("region", { name: "Currently reading" }),
  ).toContainText("You are not reading anything");
});

test("a book added under Wishlist is wished for", async ({
  page,
  isMobile,
}) => {
  await setupAdmin(page);
  await page.goto("/reading");
  await openTab(page, isMobile, "Want to read");
  await expect(addTo(page, "Want to read")).toHaveCount(0);

  await addTo(page, "Wishlist").click();
  const dialog = addDialog(page);
  await dialog.getByRole("tab", { name: "Enter by hand" }).click();
  await expect(
    dialog.getByRole("radio", { name: /reading list/i }),
  ).toBeChecked();
  await expect(dialog).not.toContainText("Starts as");
  await dialog.getByLabel("Title", { exact: true }).fill("Field Notes");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();

  await expect(dialog).toBeHidden();
  const wishlist = page.getByRole("region", { name: "Wishlist" });
  await expect(wishlist).toContainText("Field Notes");

  // On the narrowest phone both buttons stay beside the heading.
  await page.setViewportSize({ width: 375, height: 700 });
  await openTab(page, true, "Want to read");
  const boxes = await Promise.all(
    [
      wishlist.getByRole("heading", { name: "Wishlist" }),
      wishlist.getByRole("button", { name: "Share wishlist" }),
      addTo(page, "Wishlist"),
    ].map((locator) => locator.boundingBox()),
  );
  const middles = boxes.map((box) => (box ? box.y + box.height / 2 : 0));
  expect(Math.max(...middles) - Math.min(...middles)).toBeLessThan(4);
});
