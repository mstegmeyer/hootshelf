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
  // A lower page that day would not count while the wrong one is there.
  await dialog.getByLabel("I am on page").fill("24");
  await dialog.getByLabel("Read on").fill("2026-01-12");
  await expect(dialog).toContainText(
    "Page 240 of 300 on Jan 12, 2026 stays your progress",
  );
  // The note points at the list, so it has opened.
  await expect(entries.getByRole("listitem")).toHaveCount(2);

  await entries
    .getByRole("button", { name: "Remove Page 240 of 300 on Jan 12, 2026" })
    .click();
  await expect(entries.getByRole("listitem")).toHaveCount(1);
  await expect(entries).toContainText("1 entry");
  await expect(entries.getByText("Page 60 of 300")).toBeVisible();
  await expect(dialog).not.toContainText("stays your progress");

  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(card).toContainText("Page 24 of 300");

  // Folded again on the next opening, and opened by its row.
  await card.getByRole("button", { name: "Update progress" }).click();
  await expect(entries.getByRole("listitem").first()).toBeHidden();
  await entries.getByText("Logged so far").click();
  await expect(entries.getByRole("listitem")).toHaveCount(2);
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

test("not finished yet asks before a rating is lost", async ({ page }) => {
  const book = await openBook(page);
  await finishBook(page.request, book.id, "2026-03-04");
  await rateBook(page.request, book.id, 4);
  await page.reload();
  const card = yourReading(page);
  const dialog = page.getByRole("dialog", { name: "Not finished yet?" });

  await chooseInStatusMenu(page, "Not finished yet");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(card).toContainText("Finished on Mar 4, 2026");

  await chooseInStatusMenu(page, "Not finished yet");
  await dialog.getByRole("button", { name: "Not finished yet" }).click();
  await expect(statusButton(page, "Reading")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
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

const clearDialog = (page: Page) =>
  page.getByRole("dialog", { name: "Clear your reading status?" });

async function expectNoStatus(page: Page) {
  for (const name of ["Want to read", "Reading", "Read", "Abandoned"]) {
    await expect(statusButton(page, name)).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  }
}

test("clearing the status", async ({ page }) => {
  const book = await openBook(page);
  await finishBook(page.request, book.id, "2019-03-10");
  await setStatus(page.request, book.id, "reading");
  await page.reload();
  const card = yourReading(page);
  const confirm = clearDialog(page).getByRole("button", {
    name: "Clear status",
  });

  await chooseInStatusMenu(page, "Clear status");
  await confirm.click();
  await expect(statusButton(page, "Read")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(card).toContainText("Finished on Mar 10, 2019");
  await expect(card).not.toContainText("Read once before");

  await chooseInStatusMenu(page, "Clear status");
  await expect(clearDialog(page)).toContainText("Finished on Mar 10, 2019");
  await confirm.click();
  await expect(statusMenu(page)).toBeHidden();
  await expectNoStatus(page);
});

test("clearing asks first when progress would be lost", async ({ page }) => {
  const now = await stopClock(page);
  const book = await openBook(page, { pageCount: 300 });
  await setStatus(page.request, book.id, "reading", today(now));
  await addProgress(page.request, book.id, today(now), 60);
  await page.reload();
  const card = yourReading(page);

  await chooseInStatusMenu(page, "Clear status");
  const dialog = clearDialog(page);
  await expect(dialog).toContainText("Your status “Reading”");
  await expect(dialog).toContainText(`Started ${formatDate(now)}`);
  await expect(dialog).toContainText("Your progress: Page 60 of 300");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(card).toContainText("Page 60 of 300");

  await chooseInStatusMenu(page, "Clear status");
  await dialog.getByRole("button", { name: "Clear status" }).click();
  await expect(statusMenu(page)).toBeHidden();
  await expectNoStatus(page);
});

test("clearing a plain want to read does not ask", async ({ page }) => {
  const book = await openBook(page);
  await setStatus(page.request, book.id, "want");
  await page.reload();

  await chooseInStatusMenu(page, "Clear status");
  await expect(statusMenu(page)).toBeHidden();
  await expect(clearDialog(page)).toHaveCount(0);
  await expectNoStatus(page);
});

test("clearing the status of a book outside the library removes it", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Kindred", wantToRead: true });
  await setStatus(page.request, book.id, "want");
  await page.goto(`/books/${book.id}`);

  await chooseInStatusMenu(page, "Clear status");
  await expect(page).toHaveURL(/\/reading$/);
  const res = await page.request.get(`/api/v1/books/${book.id}`);
  expect(res.status()).toBe(404);
});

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

test("Finished and Clear keep the focus while they save", async ({ page }) => {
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

  await page.route(`**/api/v1/reading/books/${book.id}`, (route) =>
    route.request().method() === "DELETE"
      ? route.fulfill({ status: 400 })
      : route.continue(),
  );
  await page.reload();
  await statusMenu(page).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "Clear status" }).press("Enter");
  await page.getByRole("button", { name: "Clear status" }).press("Enter");
  await expect(card.getByRole("alert")).toBeVisible();
  await expect(statusMenu(page)).toBeFocused();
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
