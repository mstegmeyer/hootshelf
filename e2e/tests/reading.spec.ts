import type { Locator, Page } from "@playwright/test";
import { buildEpub } from "../../apps/server/src/test/epub.ts";
import { addFile, createBook, createLocation } from "../catalogue.ts";
import {
  addToBook,
  createMember,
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
import { dismissToast, toasts } from "../toast.ts";

const formatDate = (date: Date) =>
  new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(date);

const yourReading = (page: Page) =>
  page.getByRole("region", { name: "Reading", exact: true });
const statusButton = (page: Page, name: string) =>
  page
    .getByRole("group", { name: "Reading status" })
    .getByRole("button", { name, exact: true });

const statusMenu = (page: Page) =>
  yourReading(page).getByRole("button", {
    name: "More about your reading status",
  });
async function chooseInStatusMenu(page: Page, name: string) {
  await statusMenu(page).click();
  await page.getByRole("menuitem", { name }).click();
}
const undoClearing = (page: Page) =>
  yourReading(page).getByRole("button", { name: "Undo: Status cleared" });
/** Clears the status with the keys, so that the focus is on "Undo". */
async function clearStatus(page: Page) {
  await statusMenu(page).press("Enter");
  await page.getByRole("menuitem", { name: "Clear status" }).press("Enter");
  await expect(undoClearing(page)).toBeFocused();
}
/** Lets the time run out in which a deletion can be undone. */
const sendDeletions = (page: Page) => page.clock.fastForward(10_000);
/** The deletions that the page sends. */
function deletionsOf(page: Page) {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "DELETE") sent.push(request.url());
  });
  return sent;
}
async function readingOf(page: Page, bookId: string) {
  const res = await page.request.get(`/api/v1/reading/books/${bookId}`);
  return res.json();
}
/** The status of the current read-through and of the earlier ones. */
async function readThroughs(page: Page, bookId: string) {
  const { current, earlier } = await readingOf(page, bookId);
  return [current, ...earlier].map((read) => read?.status);
}
/** On the phone the lists of the Reading page are tabs. */
async function openList(page: Page, isMobile: boolean, name: string) {
  if (!isMobile) return;
  await page
    .getByRole("group", { name: "Reading lists" })
    .getByRole("button", { name, exact: true })
    .click();
}
/** Notes which of `texts` are in the page from now on, however short. */
async function watchFor(page: Page, ...texts: string[]) {
  await page.evaluate((texts) => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    new MutationObserver(() => {
      const shown = document.body.textContent;
      seen.push(...texts.filter((text) => shown.includes(text)));
    }).observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }, texts);
  return () =>
    page.evaluate(() => (window as unknown as { seen: string[] }).seen);
}
const reviewDialog = (page: Page) =>
  page.getByRole("dialog", { name: "Rating, note, format and dates" });
async function openReviewDialog(page: Page) {
  await yourReading(page)
    .getByRole("button", { name: "Rating, note, format and dates" })
    .click();
  return reviewDialog(page);
}

const readAs = (dialog: Locator, name: string) =>
  dialog
    .getByRole("group", { name: "Read as" })
    .getByRole("button", { name, exact: true });

async function openBook(
  page: Page,
  input: { pageCount?: number; duration?: number } = {},
) {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {}, ...input });
  await page.goto(`/books/${book.id}`);
  await expect(yourReading(page)).toBeVisible();
  return book;
}

test("setting each status on the book page", async ({ page }) => {
  const now = await stopClock(page);
  await openBook(page);
  const card = yourReading(page);

  await statusButton(page, "Want to read").click();
  await expect(statusButton(page, "Want to read")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(card).toContainText("On your list since");

  await statusButton(page, "Reading").click();
  await expect(statusButton(page, "Reading")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(card).toContainText("No progress recorded yet");
  await expect(card).toContainText(`Started ${formatDate(now)}`);

  await statusButton(page, "Abandoned").click();
  await expect(card).toContainText(`Stopped on ${formatDate(now)}`);

  await statusButton(page, "Read").click();
  await expect(card).toContainText(`Finished on ${formatDate(now)}`);
  await expect(statusButton(page, "Abandoned")).toBeDisabled();
});

test("a reading card that cannot be loaded offers a retry", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  const reading = `**/api/v1/reading/books/${book.id}`;
  await page.route(reading, (route) => route.fulfill({ status: 503 }));
  await page.goto(`/books/${book.id}`);

  const retry = page.getByRole("button", { name: "Try again" });
  // The request is retried a few times before it counts as failed.
  await expect(retry).toBeVisible({ timeout: 15_000 });

  await page.unroute(reading);
  await retry.click();
  await expect(statusButton(page, "Reading")).toBeVisible();
});

test("updating progress and finishing from the dialog", async ({ page }) => {
  const book = await openBook(page, { pageCount: 300 });
  await setStatus(page.request, book.id, "reading", "2026-01-01");
  await addProgress(page.request, book.id, today(), 60);
  await page.reload();
  const card = yourReading(page);
  await expect(card).toContainText("Page 60 of 300");

  await card.getByRole("button", { name: "Update progress" }).click();
  let dialog = page.getByRole("dialog", { name: "Update progress" });
  await expect(dialog.getByLabel("I am on page")).toHaveValue("60");
  // The cursor starts in the page, with the page reached selected: typing
  // replaces it and Enter saves.
  await expect(dialog.getByLabel("I am on page")).toBeFocused();
  await page.keyboard.type("120");
  await expect(dialog).toContainText("40% · 60 pages since last time");
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(card).toContainText("Page 120 of 300");
  await expect(card).toContainText("40%");

  await card.getByRole("button", { name: "Update progress" }).click();
  dialog = page.getByRole("dialog", { name: "Update progress" });
  await dialog.getByLabel("Read on").fill("2026-01-20");
  await dialog.getByRole("button", { name: "I finished the book" }).click();
  await expect(dialog).toBeHidden();
  await expect(card).toContainText("Jan 1, 2026 – Jan 20, 2026");
});

test("a wrong entry is removed and logged again from the dialog", async ({
  page,
}) => {
  await page.clock.install();
  const book = await openBook(page, { pageCount: 300 });
  await setStatus(page.request, book.id, "reading", "2026-01-01");
  await addProgress(page.request, book.id, "2026-01-10", 60);
  // Meant 24, typed 240.
  await addProgress(page.request, book.id, "2026-01-12", 240);
  await page.reload();
  const card = yourReading(page);
  await expect(card).toContainText("Page 240 of 300");

  await card.getByRole("button", { name: "Update progress" }).click();
  const dialog = page.getByRole("dialog", { name: "Update progress" });
  const entries = dialog.getByRole("group", { name: "Logged so far" });
  // Folded away until it is needed.
  await expect(entries).toContainText("2 entries");
  await expect(entries.getByRole("listitem").first()).toBeHidden();
  const remove = entries.getByRole("button", {
    name: "Remove Page 240 of 300 on Jan 12, 2026",
  });
  const undo = entries.getByRole("button", {
    name: "Undo: Page 240 of 300 removed",
  });
  // Until something is typed, the field has the latest place.
  const field = dialog.getByLabel("I am on page");
  await entries.getByText("Logged so far").click();
  await remove.click();
  await expect(field).toHaveValue("60");
  await expect(dialog).toContainText("20%");
  await undo.click();
  await expect(field).toHaveValue("240");
  await entries.getByText("Logged so far").click();

  // A lower page that day would not count while the wrong one is there.
  await field.fill("24");
  await dialog.getByLabel("Read on").fill("2026-01-12");
  await expect(dialog).toContainText(
    "Page 240 of 300 on Jan 12, 2026 stays your progress",
  );
  // The note points at the list, so it has opened.
  await expect(entries.getByRole("listitem")).toHaveCount(2);

  await remove.press("Enter");
  await expect(undo).toBeFocused();
  await expect(entries).toContainText("1 entry");
  await expect(dialog).not.toContainText("stays your progress");
  await undo.press("Enter");
  await expect(remove).toBeFocused();
  await expect(entries).toContainText("2 entries");
  await expect(dialog).toContainText("stays your progress");

  await remove.click();
  await expect(entries).toContainText("1 entry");
  await expect(entries.getByText("Page 60 of 300")).toBeVisible();
  // Compared with page 60 now, not with 240.
  await field.fill("70");
  await expect(dialog).toContainText("10 pages since last time");
  await field.fill("24");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  // Also before the removal is sent.
  await expect(card).toContainText("Page 24 of 300");
  await sendDeletions(page);
  await expect
    .poll(async () => {
      const res = await page.request.get(`/api/v1/reading/books/${book.id}`);
      const { entries: left } = (await res.json()).current;
      return left.map((entry: { page: number }) => entry.page);
    })
    .toEqual([24, 60]);

  // Folded again on the next opening, and opened by its row.
  await card.getByRole("button", { name: "Update progress" }).click();
  await expect(entries.getByRole("listitem").first()).toBeHidden();
  await entries.getByText("Logged so far").click();
  await expect(entries.getByRole("listitem")).toHaveCount(2);
});

test("Enter after the last entry has gone saves nothing", async ({ page }) => {
  await page.clock.install();
  const book = await openBook(page, { pageCount: 300 });
  await setStatus(page.request, book.id, "reading", "2026-01-01");
  await addProgress(page.request, book.id, "2026-01-10", 60);
  await page.reload();
  await yourReading(page)
    .getByRole("button", { name: "Update progress" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Update progress" });
  const entries = dialog.getByRole("group", { name: "Logged so far" });
  await entries.getByText("Logged so far").click();
  const remove = entries.getByRole("button", { name: /^Remove Page 60/ });
  const undo = entries.getByRole("button", { name: /^Undo/ });
  await remove.press("Enter");
  await undo.press("Enter");
  await expect(remove).toBeFocused();
  await remove.press("Enter");
  await expect(undo).toBeFocused();

  const posted: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST") posted.push(request.url());
  });
  await sendDeletions(page);
  await expect(undo).toBeHidden();
  await page.keyboard.press("Enter");
  await expect(entries).toBeHidden();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
  expect(posted).toEqual([]);
});

for (const from of ["the dialog", "the card"]) {
  test(`finishing from ${from} outlives a removed entry at the end`, async ({
    page,
  }) => {
    await page.clock.install();
    const book = await openBook(page, { duration: hours(10) });
    await setStatus(page.request, book.id, "reading", "2026-01-01");
    await addTimeProgress(page.request, book.id, today(), hours(10));
    await page.reload();
    const card = yourReading(page);
    await card.getByRole("button", { name: "Update progress" }).click();
    const dialog = page.getByRole("dialog", { name: "Update progress" });
    await dialog.getByText("Logged so far").click();
    await dialog.getByRole("button", { name: /^Remove/ }).click();
    const removed = page.waitForResponse(
      (response) => response.request().method() === "DELETE",
    );
    if (from === "the dialog") {
      await dialog.getByRole("button", { name: "I finished the book" }).click();
    } else {
      await dialog.getByRole("button", { name: "Close" }).click();
      await card.getByRole("button", { name: "Finished", exact: true }).click();
    }
    await expect(statusButton(page, "Read")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await sendDeletions(page);
    await removed;
    expect(await readThroughs(page, book.id)).toEqual(["read"]);
  });
}

test("a removed entry counts no more on the Reading page either", async ({
  page,
}) => {
  await page.clock.install();
  const book = await openBook(page, { pageCount: 300 });
  await setStatus(page.request, book.id, "reading", "2026-01-01");
  await addProgress(page.request, book.id, "2026-01-10", 60);
  await addProgress(page.request, book.id, "2026-01-12", 240);
  await page.goto("/reading");
  const card = page
    .getByRole("region", { name: "Currently reading" })
    .getByRole("listitem");
  await expect(card).toContainText("Page 240 of 300");

  const update = card.getByRole("button", { name: "Update progress" });
  await update.click();
  const dialog = page.getByRole("dialog", { name: "Update progress" });
  const page240 = "Page 240 of 300";
  await dialog.getByText("Logged so far").click();
  await dialog
    .getByRole("button", { name: `Remove ${page240} on Jan 12, 2026` })
    .click();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(card).toContainText("Page 60 of 300");
  await update.click();
  await expect(dialog.getByLabel("I am on page")).toHaveValue("60");
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();

  // The list, which still says 240, is the last answer to come.
  const release = Promise.withResolvers<void>();
  await page.route("**/api/v1/reading/current", async (route) => {
    await release.promise;
    await route.continue();
  });
  const seen = await watchFor(page, page240);
  const isRemoved = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/api/v1/reading/books/${book.id}`) &&
      response.request().method() === "GET",
  );
  await sendDeletions(page);
  await isRemoved;
  await expect(card).toContainText("Page 60 of 300");
  const listed = page.waitForResponse("**/api/v1/reading/current");
  release.resolve();
  await listed;
  await expect(card).toContainText("Page 60 of 300");
  await update.click();
  await expect(
    dialog.getByRole("group", { name: "Logged so far" }),
  ).toContainText("1 entry");
  expect(await seen()).toEqual([]);
});

test("a page beyond the book's length is refused and points to Edit details", async ({
  page,
}) => {
  const book = await openBook(page, { pageCount: 896 });
  await setStatus(page.request, book.id, "reading", "2026-01-01");
  await page.reload();
  const card = yourReading(page);

  await card.getByRole("button", { name: "Update progress" }).click();
  const dialog = page.getByRole("dialog", { name: "Update progress" });
  const field = dialog.getByLabel("I am on page");
  await field.fill("9999");
  await page.keyboard.press("Enter");
  // No native bubble: the form stays open with its own message.
  await expect(
    dialog.getByText(
      "This book has 896 pages. If your edition has more, change the page count under Edit details.",
    ),
  ).toBeVisible();
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled();
  await expect(dialog.getByText("100%")).toBeHidden();
  await expect(dialog.getByRole("button", { name: /edition/ })).toHaveCount(0);

  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
  await expect(card).toContainText("No progress recorded yet");
});

test("entering the last page finishes the book and can be undone", async ({
  page,
}) => {
  const book = await openBook(page, { pageCount: 300 });
  await setStatus(page.request, book.id, "reading", "2026-01-01");
  await addProgress(page.request, book.id, "2026-01-10", 60);
  await page.reload();
  const card = yourReading(page);

  await card.getByRole("button", { name: "Update progress" }).click();
  const dialog = page.getByRole("dialog", { name: "Update progress" });
  await dialog.getByLabel("I am on page").fill("300");
  await expect(dialog).toContainText("100% · 240 pages since last time");
  await dialog.getByLabel("Read on").fill("2026-01-20");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(card).toContainText("Jan 1, 2026 – Jan 20, 2026");
  await expect(toasts(page)).toContainText("Marked “Dune” as read");

  await toasts(page).getByRole("button", { name: "Undo" }).click();
  await expect(statusButton(page, "Reading")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(card).toContainText("Page 60 of 300");
});

test("finishing with a date and without one", async ({ page }) => {
  const now = await stopClock(page);
  const book = await openBook(page);
  await setStatus(page.request, book.id, "reading", "2026-01-01");
  await page.reload();
  const card = yourReading(page);

  await card.getByRole("button", { name: "Finished", exact: true }).click();
  await expect(card).toContainText(`Jan 1, 2026 – ${formatDate(now)}`);

  let dialog = await openReviewDialog(page);
  await dialog.getByLabel("Started on: Date not known").check();
  await dialog.getByLabel("Finished on", { exact: true }).fill("2026-03-04");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(card).toContainText("Finished on Mar 4, 2026");

  dialog = await openReviewDialog(page);
  await dialog.getByLabel("Finished on: Date not known").check();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(card).toContainText("Finished, date not known");
});

test("finishing on the book page can be undone", async ({ page }) => {
  const now = await stopClock(page);
  const book = await openBook(page, { pageCount: 300 });
  await setStatus(page.request, book.id, "reading", "2026-01-01");
  await addProgress(page.request, book.id, today(now), 60);
  await page.reload();
  const card = yourReading(page);
  await expect(card).toContainText("Page 60 of 300");

  await card.getByRole("button", { name: "Finished", exact: true }).click();
  await expect(toasts(page)).toContainText("Marked “Dune” as read");
  await expect(card).toContainText(`Jan 1, 2026 – ${formatDate(now)}`);
  await toasts(page).getByRole("button", { name: "Undo" }).click();
  await expect(statusButton(page, "Reading")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(card).toContainText("Page 60 of 300");
  await expect(card).toContainText("Started Jan 1, 2026");
});

test("finishing from Update progress can be undone", async ({ page }) => {
  const now = await stopClock(page);
  const book = await openBook(page, { pageCount: 300 });
  await setStatus(page.request, book.id, "reading", "2026-01-01");
  await addProgress(page.request, book.id, today(now), 60);
  await page.reload();
  const card = yourReading(page);
  await expect(card).toContainText("Page 60 of 300");

  await card.getByRole("button", { name: "Update progress" }).click();
  const dialog = page.getByRole("dialog", { name: "Update progress" });
  await dialog.getByRole("button", { name: "I finished the book" }).click();
  await expect(dialog).toBeHidden();
  await expect(card).toContainText(`Jan 1, 2026 – ${formatDate(now)}`);
  await expect(toasts(page)).toContainText("Marked “Dune” as read");
  await toasts(page).getByRole("button", { name: "Undo" }).click();
  await expect(statusButton(page, "Reading")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(card).toContainText("Page 60 of 300");
  await expect(card).toContainText("Started Jan 1, 2026");
});

test("changing the finish date shows no toast", async ({ page }) => {
  const book = await openBook(page);
  await finishBook(page.request, book.id, "2026-03-04");
  await page.reload();
  const card = yourReading(page);
  await expect(card).toContainText("Finished on Mar 4, 2026");

  const dialog = await openReviewDialog(page);
  await dialog.getByLabel("Finished on", { exact: true }).fill("2026-03-05");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(card).toContainText("Finished on Mar 5, 2026");
  await expect(toasts(page).getByRole("listitem")).toHaveCount(0);
});

test("both dates move past the old finish date at once", async ({ page }) => {
  const book = await openBook(page);
  await setStatus(page.request, book.id, "reading", "2026-03-01");
  await finishBook(page.request, book.id, "2026-03-04");
  await page.reload();
  const card = yourReading(page);
  await expect(card).toContainText("Mar 1, 2026 – Mar 4, 2026");

  const dialog = await openReviewDialog(page);
  const started = dialog.getByLabel("Started on", { exact: true });
  await started.fill("2026-03-10");
  await expect(dialog.getByRole("alert")).toContainText(
    "The end date cannot be before the start date.",
  );
  await dialog.getByLabel("Finished on", { exact: true }).fill("2026-03-15");
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(card).toContainText("Mar 10, 2026 – Mar 15, 2026");
});

test("saving again after an error sends what is still missing", async ({
  page,
}) => {
  const book = await openBook(page);
  await setStatus(page.request, book.id, "reading", "2026-03-01");
  await finishBook(page.request, book.id, "2026-03-04");
  await page.reload();
  const card = yourReading(page);
  let finishes = 0;
  await page.route("**/api/v1/reading/books/*/finish", (route) => {
    finishes += 1;
    return route.continue();
  });
  await page.route(
    "**/api/v1/reading/books/*/start-date",
    (route) => route.fulfill({ status: 500 }),
    { times: 1 },
  );

  const dialog = await openReviewDialog(page);
  await dialog.getByLabel("Started on", { exact: true }).fill("2026-03-10");
  await dialog.getByLabel("Finished on", { exact: true }).fill("2026-03-15");
  await dialog.getByRole("textbox", { name: "Note" }).fill("Spice.");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(card).toContainText("Mar 10, 2026 – Mar 15, 2026");
  await expect(card).toContainText("Spice.");
  expect(finishes).toBe(1);
});

test("a book that is not finished yet goes back to Reading", async ({
  page,
}) => {
  const book = await openBook(page);
  await finishBook(page.request, book.id, "2026-03-04");
  await page.reload();
  const card = yourReading(page);

  await chooseInStatusMenu(page, "Not finished yet");
  await expect(toasts(page)).toContainText("Back to Reading");
  await expect(statusButton(page, "Reading")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await toasts(page).getByRole("button", { name: "Undo" }).click();
  await expect(card).toContainText("Finished on Mar 4, 2026");
});

test("not finished yet keeps the rating", async ({ page }) => {
  const book = await openBook(page);
  await finishBook(page.request, book.id, "2026-03-04");
  await rateBook(page.request, book.id, 4, "Spice.");
  await page.reload();
  const card = yourReading(page);
  const stars = card.getByRole("radio", { name: "4 of 5 stars" });
  await expect(stars).toBeChecked();

  await chooseInStatusMenu(page, "Not finished yet");
  await expect(statusButton(page, "Reading")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(stars).toHaveCount(0);
  await expect(card).not.toContainText("Spice.");

  await toasts(page).getByRole("button", { name: "Undo" }).click();
  await expect(card).toContainText("Finished on Mar 4, 2026");
  await expect(stars).toBeChecked();
  await expect(card).toContainText("Spice.");

  await chooseInStatusMenu(page, "Not finished yet");
  await card.getByRole("button", { name: "Finished", exact: true }).click();
  await expect(stars).toBeChecked();
  await expect(card).toContainText("Spice.");
});

test("undoing a finish without a status before clears it", async ({ page }) => {
  await openBook(page);
  await statusButton(page, "Read").click();
  await expect(toasts(page)).toContainText("Marked “Dune” as read");
  await expect(statusButton(page, "Read")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await toasts(page).getByRole("button", { name: "Undo" }).click();
  await expectNoStatus(page);
});

test("abandoning a book can be undone", async ({ page }) => {
  await openBook(page);
  await statusButton(page, "Reading").click();
  await expect(statusButton(page, "Reading")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await statusButton(page, "Abandoned").click();
  await expect(toasts(page)).toContainText("Gave up “Dune”");
  await toasts(page).getByRole("button", { name: "Undo" }).click();
  await expect(statusButton(page, "Reading")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(statusButton(page, "Abandoned")).toHaveAttribute(
    "aria-pressed",
    "false",
  );
});

test("abandoning a wanted book can be undone", async ({ page }) => {
  const book = await openBook(page);
  await setStatus(page.request, book.id, "want");
  await page.reload();
  await statusButton(page, "Abandoned").click();
  await toasts(page).getByRole("button", { name: /^Undo/ }).click();
  await expect(statusButton(page, "Want to read")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(await readThroughs(page, book.id)).toEqual(["want"]);
  expect((await readingOf(page, book.id)).current.startedOn).toBeNull();
});

test("an abandoned book that cannot be picked up says so", async ({
  page,
  isMobile,
}) => {
  const book = await openBook(page);
  await setStatus(page.request, book.id, "abandoned");
  await page.route(`**/api/v1/reading/books/${book.id}`, (route) =>
    route.fulfill({
      status: 500,
      json: { error: { code: "internal", message: "broken" } },
    }),
  );
  await page.goto("/reading");
  await openList(page, isMobile, "Abandoned");
  await page.getByRole("button", { name: "Pick up again" }).click();
  await expect(toasts(page).locator(".bg-danger")).toContainText(
    "Something went wrong",
  );
});

test("a finish after abandoning offers no undo", async ({ page }) => {
  const book = await openBook(page);
  await setStatus(page.request, book.id, "abandoned");
  await page.reload();
  await statusButton(page, "Read").click();
  await expect(toasts(page)).toContainText("Marked “Dune” as read");
  await expect(toasts(page).getByRole("button", { name: "Undo" })).toHaveCount(
    0,
  );
});

test("changing and removing the start date", async ({ page }) => {
  const now = await stopClock(page);
  const book = await openBook(page);
  await setStatus(page.request, book.id, "reading", today(now));
  await page.reload();
  const card = yourReading(page);
  await expect(card).toContainText(`Started ${formatDate(now)}`);

  await card.getByRole("button", { name: "Change start date" }).click();
  let dialog = page.getByRole("dialog", { name: "When did you start?" });
  await dialog.getByLabel("Started on").fill("2026-10-02");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(card).toContainText("Started Oct 2, 2026");

  await card.getByRole("button", { name: "Change start date" }).click();
  dialog = page.getByRole("dialog", { name: "When did you start?" });
  await dialog.getByLabel("I do not remember the date").check();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(card).toContainText("Start date not known");
});

test("a re-read keeps the earlier read", async ({ page }) => {
  const book = await openBook(page);
  await finishBook(page.request, book.id, "2019-03-10");
  await page.reload();

  await statusButton(page, "Read again").click();
  const card = yourReading(page);
  await expect(card).toContainText("No progress recorded yet");
  await expect(card).toContainText("Read once before, finished March 2019");
});

async function expectNoStatus(page: Page) {
  for (const name of ["Want to read", "Reading", "Read", "Abandoned"]) {
    await expect(statusButton(page, name)).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  }
}

test("clearing the status", async ({ page }) => {
  await page.clock.install();
  const book = await openBook(page);
  await finishBook(page.request, book.id, "2019-03-10");
  await setStatus(page.request, book.id, "reading");
  await page.reload();
  const card = yourReading(page);

  await clearStatus(page);
  await expectNoStatus(page);
  await sendDeletions(page);
  await expect(statusButton(page, "Read")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(card).toContainText("Finished on Mar 10, 2019");
  await expect(card).not.toContainText("Read once before");

  await clearStatus(page);
  await sendDeletions(page);
  await expect(card).not.toContainText("Status cleared");
  await expect(statusMenu(page)).toBeHidden();
  await expectNoStatus(page);
  // Not one of the statuses, which the next Enter would set.
  await expect(
    card.getByRole("heading", { name: "Reading", exact: true }),
  ).toBeFocused();
});

test("clearing can be undone", async ({ page }) => {
  await page.clock.install();
  const book = await openBook(page, { pageCount: 300 });
  await setStatus(page.request, book.id, "reading");
  await addProgress(page.request, book.id, today(), 60);
  await page.reload();
  const card = yourReading(page);
  const sent = deletionsOf(page);

  await clearStatus(page);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expectNoStatus(page);
  await expect(card).not.toContainText("Page 60 of 300");
  await undoClearing(page).press("Enter");
  await expect(card).toContainText("Page 60 of 300");
  await expect(statusButton(page, "Reading")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(statusMenu(page)).toBeFocused();
  await sendDeletions(page);
  expect(sent).toEqual([]);
});

test("choosing a status takes the clearing back", async ({ page }) => {
  await page.clock.install();
  const book = await openBook(page, { pageCount: 300 });
  await setStatus(page.request, book.id, "reading");
  await addProgress(page.request, book.id, today(), 60);
  await page.reload();
  const card = yourReading(page);
  const sent = deletionsOf(page);

  await clearStatus(page);
  await statusButton(page, "Reading").press("Enter");
  await expect(card).toContainText("Page 60 of 300");
  await expect(statusButton(page, "Reading")).toBeFocused();

  await clearStatus(page);
  await statusButton(page, "Abandoned").press("Enter");
  await expect(statusButton(page, "Abandoned")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(statusButton(page, "Abandoned")).toBeFocused();
  await expect(card).toContainText("Page 60 of 300");
  await sendDeletions(page);
  await expect(statusButton(page, "Abandoned")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(sent).toEqual([]);
});

for (const [seen, name, status] of [
  ["Read", "Want to read", "want"],
  ["Read", "Reading", "reading"],
  ["Read", "Abandoned", "abandoned"],
  ["Abandoned", "Want to read", "want"],
  ["Abandoned", "Reading", "reading"],
  ["Abandoned", "Read", "read"],
] as const) {
  test(`${seen} by mistake becomes ${name} after clearing`, async ({
    page,
  }) => {
    await page.clock.install();
    const book = await openBook(page);
    await statusButton(page, seen).click();
    await expect(statusButton(page, seen)).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await clearStatus(page);
    // The buttons of a book without a status.
    await expectNoStatus(page);
    await statusButton(page, name).press("Enter");
    await expect(statusButton(page, name)).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await sendDeletions(page);
    await expect(yourReading(page)).not.toContainText("before");
    // Changed, with no other one beside it.
    expect(await readThroughs(page, book.id)).toEqual([status]);
    // As without the mistake.
    expect((await readingOf(page, book.id)).current.startedOn).toBe(
      status === "reading" ? today() : null,
    );
    const statistics = await page.request.get(
      `/api/v1/statistics?year=${today().slice(0, 4)}&today=${today()}`,
    );
    expect((await statistics.json()).allTime).toBe(status === "read" ? 1 : 0);
  });
}

test("a correction that stops halfway shows what the server has", async ({
  page,
}) => {
  await page.clock.install();
  const book = await openBook(page);
  await finishBook(page.request, book.id, today());
  await page.reload();
  await page.route(`**/api/v1/reading/books/${book.id}`, (route) =>
    route.request().method() === "PUT"
      ? route.fulfill({
          status: 500,
          json: { error: { code: "internal", message: "broken" } },
        })
      : route.continue(),
  );
  await clearStatus(page);
  await statusButton(page, "Abandoned").press("Enter");
  await expect(yourReading(page)).toContainText("Something went wrong");
  await expect(statusButton(page, "Reading")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("a finish undone from its toast is no longer cleared", async ({
  page,
}) => {
  await page.clock.install();
  const book = await openBook(page);
  await setStatus(page.request, book.id, "reading");
  await page.reload();
  const card = yourReading(page);
  const finished = card.getByRole("button", { name: "Finished", exact: true });
  await finished.click();
  const undoFinish = toasts(page).getByRole("button", { name: /^Undo/ });
  await expect(undoFinish).toBeVisible();
  await clearStatus(page);
  await undoFinish.click();
  await expect(statusButton(page, "Reading")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(card).not.toContainText("Status cleared");
  // The same status as the cleared one, but set since then.
  await finished.click();
  await expect(statusButton(page, "Read")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await sendDeletions(page);
  await expect(statusMenu(page)).toBeVisible();
  expect(await readThroughs(page, book.id)).toEqual(["read"]);
});

test("a finish undone away from the book is no longer cleared", async ({
  page,
}) => {
  await page.clock.install();
  const book = await openBook(page);
  await setStatus(page.request, book.id, "reading");
  await page.reload();
  const sent = deletionsOf(page);
  await yourReading(page)
    .getByRole("button", { name: "Finished", exact: true })
    .click();
  const undoFinish = toasts(page).getByRole("button", { name: /^Undo/ });
  await expect(undoFinish).toBeVisible();
  await clearStatus(page);
  await page.getByRole("link", { name: "Reading", exact: true }).click();
  await undoFinish.click();
  const current = page.getByRole("region", { name: "Currently reading" });
  await current.getByRole("button", { name: "Finished", exact: true }).click();
  await expect(current).toContainText("You are not reading anything");
  await sendDeletions(page);
  expect(await readThroughs(page, book.id)).toEqual(["read"]);
  expect(sent).toEqual([]);
});

for (const [first, second, left] of [
  ["Read", "Read again", ["reading", "read"]],
  ["Abandoned", "Want to read", ["want", "abandoned"]],
] as const) {
  test(`the undo of ${first} leaves alone what was set since`, async ({
    page,
  }) => {
    const book = await openBook(page);
    await statusButton(page, first).click();
    const undo = toasts(page).getByRole("button", { name: /^Undo/ });
    await expect(undo).toBeVisible();
    await statusButton(page, second).click();
    await expect.poll(() => readThroughs(page, book.id)).toEqual(left);
    await undo.click();
    await expect(toasts(page).locator(".bg-danger")).toBeVisible();
    expect(await readThroughs(page, book.id)).toEqual(left);
  });
}

test("a status set elsewhere outlives a clearing from before", async ({
  page,
}) => {
  await page.clock.install();
  const book = await openBook(page);
  await setStatus(page.request, book.id, "want");
  await page.reload();

  await clearStatus(page);
  await setStatus(page.request, book.id, "reading");
  await sendDeletions(page);
  await expect(statusButton(page, "Reading")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(toasts(page)).not.toContainText("could not be deleted");
});

test("a refused clearing brings the status back and says why", async ({
  page,
}) => {
  await page.clock.install();
  const book = await openBook(page);
  await setStatus(page.request, book.id, "reading");
  await page.route(`**/api/v1/reading/books/${book.id}?*`, (route) =>
    route.fulfill({
      status: 500,
      json: { error: { code: "internal", message: "broken" } },
    }),
  );
  await page.reload();

  await clearStatus(page);
  await sendDeletions(page);
  await expect(toasts(page)).toContainText(
    "Your status for “Dune” could not be deleted. Something went wrong.",
  );
  await expect(statusButton(page, "Reading")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(statusMenu(page)).toBeFocused();
});

/** A book that nobody has, which goes with its status. */
async function openWish(page: Page) {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Kindred", wantToRead: true });
  await setStatus(page.request, book.id, "want");
  await page.goto(`/books/${book.id}`);
  const isGone = async () =>
    (await page.request.get(`/api/v1/books/${book.id}`)).status() === 404;
  return { ...book, isGone };
}

test("clearing the status of a book outside the library removes it", async ({
  page,
}) => {
  await page.clock.install();
  const book = await openWish(page);
  await clearStatus(page);
  const seen = await watchFor(
    page,
    "On your list since",
    "This book is not in the library any more.",
  );
  await sendDeletions(page);
  await expect(page).toHaveURL(/\/reading$/);
  await expect.poll(book.isGone).toBe(true);
  await expect(page.getByText("Kindred")).toHaveCount(0);
  expect(await seen()).toEqual([]);
});

test("whoever has left a book that goes with its status is not moved", async ({
  page,
}) => {
  await page.clock.install();
  const book = await openWish(page);
  await clearStatus(page);
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Library" })
    .click();
  await expect(page).toHaveURL(/\/library$/);
  await sendDeletions(page);
  await expect.poll(book.isGone).toBe(true);
  await expect(page).toHaveURL(/\/library$/);
});

test("a cleared book leaves the books being read at once", async ({ page }) => {
  await page.clock.install();
  const book = await openBook(page);
  await setStatus(page.request, book.id, "reading");
  await page.reload();
  await clearStatus(page);
  await page.getByRole("link", { name: "Reading", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "Currently reading" }),
  ).toContainText("You are not reading anything at the moment.");
});

for (const [name, empty] of [
  ["Want to read", "Nothing on your list is within reach."],
  ["Read", "No books finished in"],
  ["Abandoned", "You have not abandoned any books."],
] as const) {
  test(`a cleared book leaves the list of ${name} at once`, async ({
    page,
    isMobile,
  }) => {
    await page.clock.install();
    await openBook(page);
    await statusButton(page, name).click();
    await clearStatus(page);
    await page.getByRole("link", { name: "Reading", exact: true }).click();
    const list = name === "Read" ? "Finished" : name;
    await openList(page, isMobile, list);
    const section = page.getByRole("region", { name: list, exact: true });
    await expect(section).toContainText(empty);
    await expect(section.getByText("Dune")).toHaveCount(0);
  });
}

test("a wishlist book links to the buy page until the household owns it", async ({
  page,
}) => {
  await setupAdmin(page);
  const wished = await createBook(page, {
    title: "The Hobbit",
    isbns: ["9780261102217"],
    wantToRead: true,
  });
  const noIsbn = await createBook(page, { title: "No ISBN", wantToRead: true });
  await setStatus(page.request, wished.id, "want");
  await setStatus(page.request, noIsbn.id, "want");

  await page.goto(`/books/${noIsbn.id}`);
  await expect(yourReading(page)).toContainText("On your list since");
  await expect(page.getByRole("link", { name: "Buy this book" })).toHaveCount(
    0,
  );

  await page.goto(`/books/${wished.id}`);
  const buy = yourReading(page).getByRole("link", { name: "Buy this book" });
  await expect(buy).toHaveAttribute(
    "href",
    "https://hootshelf.com/buy/?isbn=9780261102217",
  );
  await expect(buy).toHaveAttribute("target", "_blank");
  await expect(buy).toHaveAttribute("rel", /\bnoreferrer\b/);
  await expect(yourReading(page)).toContainText("earns a commission");
  await expect(yourReading(page)).not.toContainText("hootshelf.com");

  await addToBook(page, "Add a copy");
  const dialog = page.getByRole("dialog", { name: "Add a copy" });
  await dialog.getByRole("button", { name: "Add copy" }).click();
  await expect(dialog).toBeHidden();
  await expect(buy).toHaveCount(0);
});

const hours = (n: number) => n * 3_600_000;

test("logging listening time", async ({ page }) => {
  const book = await openBook(page, { duration: hours(10) });
  await setStatus(page.request, book.id, "reading");
  await page.reload();
  const card = yourReading(page);

  await card.getByRole("button", { name: "Update progress" }).click();
  let dialog = page.getByRole("dialog", { name: "Update progress" });
  const unit = dialog.getByRole("group", { name: "Log as" });
  await expect(unit.getByRole("radio", { name: "Page" })).toBeChecked();
  await unit.getByRole("radio", { name: "Time" }).check();
  const time = dialog.getByRole("group", { name: "Time reached" });
  await expect(time.getByLabel("Hours")).toHaveValue("");
  await expect(time.getByLabel("Minutes")).toHaveValue("");
  await expect(time.getByLabel("Seconds")).toHaveValue("");
  await time.getByLabel("Hours").fill("3");
  await expect(dialog).toContainText("30%");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(card).toContainText("3:00:00 of 10:00:00");
  await expect(card).toContainText("30%");

  await card.getByRole("button", { name: "Update progress" }).click();
  dialog = page.getByRole("dialog", { name: "Update progress" });
  await expect(
    dialog.getByRole("radio", { name: "Time", exact: true }),
  ).toBeChecked();
  await expect(time.getByLabel("Hours")).toHaveValue("3");
  await expect(time.getByLabel("Minutes")).toHaveValue("0");
  await expect(time.getByLabel("Seconds")).toHaveValue("0");
  // The cursor starts in the hours: typing replaces them and Enter saves.
  await expect(time.getByLabel("Hours")).toBeFocused();
  await page.keyboard.type("5");
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(card).toContainText("5:00:00 of 10:00:00");

  await card.getByRole("button", { name: "Update progress" }).click();
  await expect(time.getByLabel("Hours")).toHaveValue("5");
  await time.getByLabel("Hours").fill("6");
  await time.getByLabel("Minutes").fill("30");
  await expect(dialog).toContainText("1 h 30 min since last time");
});

test("a time beyond the length cannot be saved", async ({ page }) => {
  const book = await openBook(page, { duration: hours(10) });
  await setStatus(page.request, book.id, "reading");
  await page.reload();

  await yourReading(page)
    .getByRole("button", { name: "Update progress" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Update progress" });
  await dialog.getByRole("radio", { name: "Time" }).check();
  await dialog
    .getByRole("group", { name: "Time reached" })
    .getByLabel("Hours")
    .fill("11");
  await expect(
    dialog.getByText("The audiobook is only 10 h 0 min long."),
  ).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled();
});

test("a book without a length is logged in pages only", async ({ page }) => {
  const book = await openBook(page, { pageCount: 300 });
  await setStatus(page.request, book.id, "reading");
  await page.reload();

  await yourReading(page)
    .getByRole("button", { name: "Update progress" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Update progress" });
  await expect(dialog.getByLabel("I am on page")).toBeVisible();
  await expect(dialog.getByRole("group", { name: "Log as" })).toHaveCount(0);
});

test("the Reading page shows the time reached", async ({ page }) => {
  const book = await openBook(page, { duration: hours(10) });
  await setStatus(page.request, book.id, "reading");
  await addTimeProgress(page.request, book.id, today(), hours(3));
  await page.goto("/reading");
  await expect(
    page.getByRole("region", { name: "Currently reading" }),
  ).toContainText("3:00:00 of 10:00:00");
});

test("rating a finished book from the toast, then editing the note", async ({
  page,
}) => {
  const book = await openBook(page, { pageCount: 300 });
  await setStatus(page.request, book.id, "reading", "2026-01-01");
  await page.reload();
  const card = yourReading(page);

  await card.getByRole("button", { name: "Finished", exact: true }).click();
  await toasts(page).getByRole("button", { name: "Rate" }).click();
  const dialog = reviewDialog(page);
  await dialog.getByRole("radio", { name: "4 of 5 stars" }).check();
  await dialog.getByRole("textbox", { name: "Note" }).fill("Spice.");
  await expect(dialog).toContainText("visible to everyone in the household");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(card.getByRole("radio", { name: "4 of 5 stars" })).toBeChecked();
  await expect(card).toContainText("Spice.");
  // The toast comes back with "Undo" alone.
  await expect(
    toasts(page).getByRole("button", { name: "Undo" }),
  ).toBeVisible();
  await expect(toasts(page).getByRole("button", { name: "Rate" })).toHaveCount(
    0,
  );
  await dismissToast(page);

  const edit = await openReviewDialog(page);
  await edit.getByRole("textbox", { name: "Note" }).fill("Worms.");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(card).toContainText("Worms.");
  await expect(card).not.toContainText("Spice.");
  await expect(card.getByRole("radio", { name: "4 of 5 stars" })).toBeChecked();

  await openReviewDialog(page);
  await edit.getByRole("button", { name: "Clear rating" }).click();
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(
    card.getByRole("radio", { name: "4 of 5 stars" }),
  ).not.toBeChecked();
  await expect(card).toContainText("Worms.");
});

test("the arrow keys keep rating while the stars save", async ({ page }) => {
  const book = await openBook(page);
  await finishBook(page.request, book.id, today());
  await rateBook(page.request, book.id, 2);
  // The first answer is slow, so that the second choice overtakes it.
  let slow = true;
  await page.route("**/api/v1/reading/books/*/review", async (route) => {
    if (slow) {
      slow = false;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    await route.continue();
  });
  await page.reload();
  const star = (n: number) =>
    yourReading(page).getByRole("radio", { name: `${n} of 5 stars` });

  await star(2).focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");

  await expect(star(4)).toBeChecked();
  await expect(star(4)).toBeFocused();
  await expect
    .poll(async () => {
      const res = await page.request.get(`/api/v1/reading/books/${book.id}`);
      return (await res.json()).current.rating;
    })
    .toBe(4);
  await page.waitForLoadState("networkidle");
  await expect(star(4)).toBeChecked();
});

test("Finished keeps the focus while it saves", async ({ page }) => {
  const book = await openBook(page);
  await setStatus(page.request, book.id, "reading");
  await page.route("**/api/v1/reading/books/*/finish", (route) =>
    route.fulfill({ status: 400 }),
  );
  await page.reload();
  const card = yourReading(page);
  const finished = card.getByRole("button", { name: "Finished" });
  await finished.focus();
  await page.keyboard.press("Enter");
  await expect(card.getByRole("alert")).toBeVisible();
  await expect(finished).toBeFocused();
});

test("closing the rating unsaved still leaves the finish to undo", async ({
  page,
}) => {
  const book = await openBook(page, { pageCount: 300 });
  await setStatus(page.request, book.id, "reading", "2026-01-01");
  await page.reload();
  const card = yourReading(page);

  await card.getByRole("button", { name: "Finished", exact: true }).click();
  await toasts(page).getByRole("button", { name: "Rate" }).click();
  const dialog = reviewDialog(page);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
  await toasts(page).getByRole("button", { name: "Undo" }).click();
  await expect(statusButton(page, "Reading")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(card).not.toContainText("Finished on");
});

test("the pencil changes how a book was read", async ({ page }) => {
  const book = await openBook(page);
  await finishBook(page.request, book.id, today());
  await page.reload();
  const card = yourReading(page);
  await expect(card).toContainText("Print · ");
  const save = async (dialog: Locator) => {
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toBeHidden();
  };

  let dialog = await openReviewDialog(page);
  await expect(readAs(dialog, "Print")).toHaveAttribute("aria-pressed", "true");
  await readAs(dialog, "Audiobook").click();
  await save(dialog);
  await expect(card).toContainText("Audiobook · ");

  dialog = await openReviewDialog(page);
  await readAs(dialog, "Audiobook").click();
  await expect(readAs(dialog, "Audiobook")).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await save(dialog);
  await expect(card.getByText(/^Finished on /)).toBeVisible();

  await page.reload();
  await expect(card.getByText(/^Finished on /)).toBeVisible();
});

test("another member’s rating and first note line show in the household panel", async ({
  page,
  playwright,
  baseURL,
}) => {
  const book = await openBook(page);
  const member = await createMember(page);
  const ben = await playwright.request.newContext({ baseURL });
  await signIn(ben, member);
  await finishBook(ben, book.id, today());
  await rateBook(ben, book.id, 5, "Loved it.\nSecond line.");
  await ben.dispose();

  await page.reload();
  const household = page.getByRole("region", { name: "Household" });
  await expect(
    household.getByRole("img", { name: "5 of 5 stars" }),
  ).toBeVisible();
  await expect(household).toContainText("Loved it.");
  await expect(household).not.toContainText("Second line.");
});

const formatQuestion = (page: Page) =>
  page.getByRole("dialog", { name: "How did you read it?" });

/** A book owned as a paperback and as an EPUB, open while being read. */
async function openBookInTwoForms(page: Page) {
  await setupAdmin(page);
  const room = await createLocation(page, "Living room");
  const shelf = await createLocation(page, "Big shelf", room.id);
  const book = await createBook(page, {
    title: "Dune",
    copy: { format: "paperback", locationId: shelf.id },
  });
  await addFile(page, book.id, {
    name: "dune.epub",
    mimeType: "application/epub+zip",
    buffer: Buffer.from(buildEpub({ title: "Dune" })),
  });
  await setStatus(page.request, book.id, "reading");
  await page.goto(`/books/${book.id}`);
  return book;
}

const clickFinished = (page: Page) =>
  yourReading(page)
    .getByRole("button", { name: "Finished", exact: true })
    .click();

const undoButton = (page: Page) =>
  toasts(page).getByRole("button", { name: "Undo" });

test("finishing a book you have in two forms asks how you read it", async ({
  page,
}) => {
  const book = await openBookInTwoForms(page);
  await clickFinished(page);

  const question = formatQuestion(page);
  await expect(question.getByRole("button", { name: /^Print/ })).toContainText(
    "Paperback, Living room › Big shelf",
  );
  await expect(question.getByRole("button", { name: /^E-book/ })).toContainText(
    "EPUB",
  );
  const res = await page.request.get(`/api/v1/reading/books/${book.id}`);
  expect((await res.json()).current.status).toBe("read");

  await question.getByRole("button", { name: /^E-book/ }).click();
  await expect(question).toBeHidden();
  await expect(yourReading(page)).toContainText("E-book · ");
  await expect(undoButton(page)).toBeVisible();
});

test("skipping leaves the format open", async ({ page }) => {
  await openBookInTwoForms(page);
  await clickFinished(page);

  await formatQuestion(page).getByRole("button", { name: "Skip" }).click();
  await expect(formatQuestion(page)).toBeHidden();
  await expect(undoButton(page)).toBeVisible();
  await expect(yourReading(page).getByText(/^Finished on /)).toBeVisible();
});

test("closing the question while the answer saves keeps it for the rating", async ({
  page,
}) => {
  await openBookInTwoForms(page);
  const held = Promise.withResolvers<void>();
  await page.route("**/api/v1/reading/books/*/review", async (route) => {
    await held.promise;
    await route.continue();
  });
  await clickFinished(page);
  const question = formatQuestion(page);
  await question.getByRole("button", { name: /^E-book/ }).click();
  await question.getByRole("button", { name: "Close" }).click();
  await toasts(page).getByRole("button", { name: "Rate" }).click();

  await expect(readAs(reviewDialog(page), "E-book")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  held.resolve();
});

test("finishing and the answer show that they are being saved", async ({
  page,
}) => {
  const book = await openBookInTwoForms(page);
  const answers = [
    Promise.withResolvers<void>(),
    Promise.withResolvers<void>(),
  ];
  let sent = 0;
  await page.route("**/api/v1/reading/books/**", async (route) => {
    if (route.request().method() !== "GET") await answers[sent++]?.promise;
    await route.continue();
  });
  const finished = yourReading(page).getByRole("button", {
    name: "Finished",
    exact: true,
  });
  await finished.press("Enter");
  await expect(finished).toHaveAttribute("aria-busy", "true");
  await expect(finished).toBeFocused();
  await finished.press("Enter");
  answers[0]?.resolve();

  const question = formatQuestion(page);
  const print = question.getByRole("button", { name: /^Print/ });
  const ebook = question.getByRole("button", { name: /^E-book/ });
  const place = await ebook.getByText("E-book").boundingBox();
  await ebook.press("Enter");
  await expect(ebook).toHaveAttribute("aria-busy", "true");
  await expect(ebook).toBeFocused();
  // The ring takes the place of the icon and moves nothing.
  expect(await ebook.getByText("E-book").boundingBox()).toEqual(place);
  await expect(print).toHaveAttribute("aria-disabled", "true");
  await expect(print).not.toHaveAttribute("aria-busy");
  await print.press("Enter");

  answers[1]?.resolve();
  await expect(question).toBeHidden();
  expect(sent).toBe(2);
  const res = await page.request.get(`/api/v1/reading/books/${book.id}`);
  expect((await res.json()).current.format).toBe("ebook");
});

test("Read in the status switch shows no ring on Finished", async ({
  page,
}) => {
  await openBookInTwoForms(page);
  const answer = Promise.withResolvers<void>();
  await page.route("**/api/v1/reading/books/*/finish", async (route) => {
    await answer.promise;
    await route.continue();
  });
  await statusButton(page, "Read").press("Enter");
  const finished = yourReading(page).getByRole("button", {
    name: "Finished",
    exact: true,
  });
  await expect(finished).toHaveAttribute("aria-disabled", "true");
  await expect(finished).not.toHaveAttribute("aria-busy");
  answer.resolve();
  await expect(formatQuestion(page)).toBeVisible();
});

test("a book in one form is not asked about", async ({ page }) => {
  await openBook(page);
  await statusButton(page, "Read").click();

  await expect(undoButton(page)).toBeVisible();
  await expect(yourReading(page)).toContainText("Print · ");
  await expect(formatQuestion(page)).toHaveCount(0);
});

test("changing the finish date does not ask", async ({ page }) => {
  const book = await openBookInTwoForms(page);
  await finishBook(page.request, book.id, today());
  await page.reload();

  const dialog = await openReviewDialog(page);
  await dialog.getByLabel("Started on", { exact: true }).fill("2026-01-01");
  await dialog.getByLabel("Finished on", { exact: true }).fill("2026-01-20");
  await dialog.getByRole("button", { name: "Save" }).click();

  await expect(dialog).toBeHidden();
  await expect(yourReading(page)).toContainText("Jan 1, 2026 – Jan 20, 2026");
  await expect(formatQuestion(page)).toHaveCount(0);
});

test("without the book's details there is no question", async ({ page }) => {
  const book = await openBookInTwoForms(page);
  await expect(yourReading(page)).toBeVisible();
  await page.route(`**/api/v1/books/${book.id}`, (route) => route.abort());
  await clickFinished(page);

  await expect(undoButton(page)).toBeVisible();
  await expect(formatQuestion(page)).toHaveCount(0);
});

test("an answer closes the question before the reloads are done", async ({
  page,
}) => {
  await openBookInTwoForms(page);
  await clickFinished(page);
  const question = formatQuestion(page);
  await expect(question).toBeVisible();
  const held = Promise.withResolvers<void>();
  await page.route("**/api/v1/**", async (route) => {
    if (route.request().method() === "GET") await held.promise;
    await route.continue();
  });

  await question.getByRole("button", { name: /^E-book/ }).click();
  await expect(question).toBeHidden();
  await expect(undoButton(page)).toBeVisible();
  held.resolve();
});

test("details that never arrive do not hold back the undo", async ({
  page,
}) => {
  const book = await openBookInTwoForms(page);
  await expect(yourReading(page)).toBeVisible();
  await page.route(`**/api/v1/books/${book.id}`, () => {});
  await clickFinished(page);

  // The app gives the details a few seconds.
  await expect(undoButton(page)).toBeVisible({ timeout: 10_000 });
  await expect(formatQuestion(page)).toHaveCount(0);
});
