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
import { lendCopy } from "../loans.ts";
import {
  addProgress,
  finishBook,
  rateBook,
  setStatus,
  signIn,
  today,
} from "../reading.ts";
import { toasts } from "../toast.ts";

const stage = (page: Page) =>
  page.getByRole("region", { name: "Books you are reading" });
const needs = (page: Page) => page.getByRole("region", { name: "Needs you" });
const onStage = (page: Page, title: string) =>
  stage(page).getByRole("heading", { level: 1, name: title });

/** A book being read, 300 pages, started on `on`. */
async function open(page: Page, title: string, on = "2026-12-06") {
  const book = await createBook(page, { title, pageCount: 300, copy: {} });
  await setStatus(page.request, book.id, "reading", on);
  return book;
}

async function lendOverdue(page: Page, title: string) {
  const book = await createBook(page, { title, copy: {} });
  return lendCopy(
    page,
    book.copies[0]?.id ?? "",
    { name: "Lena" },
    "2026-10-02",
    "2026-11-30",
  );
}

test("the open book's page is logged and the sentence follows", async ({
  page,
}) => {
  const now = await stopClock(page, december);
  await setupAdmin(page);
  const book = await open(page, "Middlemarch");
  await addProgress(page.request, book.id, today(now), 100);
  await page.goto("/today");

  await expect(onStage(page, "Middlemarch")).toBeVisible();
  await expect(stage(page)).toContainText("Page 100 of 300");
  await expect(stage(page)).toContainText(
    "At your 10 pages a day you finish around January 4.",
  );
  await stage(page).getByRole("button", { name: "Log pages" }).click();
  const dialog = page.getByRole("dialog", { name: "Update progress" });
  await dialog.getByLabel("I am on page").fill("150");
  await page.keyboard.press("Enter");
  await expect(stage(page)).toContainText("Page 150 of 300");
  await expect(stage(page)).toContainText(
    "At your 15 pages a day you finish around December 25.",
  );
});

test("another open book is put on the stage and stays there", async ({
  page,
}) => {
  await setupAdmin(page);
  await open(page, "Emma", "2026-01-01");
  await open(page, "Middlemarch", "2026-01-01");
  await page.goto("/today");

  await expect(onStage(page, "Middlemarch")).toBeVisible();
  await stage(page).getByRole("button", { name: "Show Emma" }).click();
  await expect(onStage(page, "Emma")).toBeVisible();
  await expect(
    stage(page).getByRole("button", { name: "Show Middlemarch" }),
  ).toBeVisible();
  await page.reload();
  await expect(onStage(page, "Emma")).toBeVisible();
});

test("a double press finishes one book, and it can be undone", async ({
  page,
}) => {
  await setupAdmin(page);
  await open(page, "Emma", "2026-01-01");
  const book = await open(page, "Middlemarch", "2026-01-01");
  await addProgress(page.request, book.id, today(), 160);
  await page.goto("/today");

  const finished = stage(page).getByRole("button", { name: "I finished it" });
  await finished.click();
  await expect(onStage(page, "Emma")).toBeVisible();
  // The second press of a double press, on what has taken the book's place.
  await finished.click();
  await expect(toasts(page)).toContainText("Marked “Middlemarch” as read");
  await page.reload();
  await expect(onStage(page, "Emma")).toBeVisible();
  const current = await page.request.get("/api/v1/reading/current");
  expect((await current.json()).items).toHaveLength(1);
});

test("finishing the book on the stage can be undone", async ({ page }) => {
  await setupAdmin(page);
  const book = await open(page, "Middlemarch", "2026-01-01");
  await addProgress(page.request, book.id, today(), 160);
  await page.goto("/today");
  await expect(stage(page)).toContainText("Page 160 of 300");

  await stage(page).getByRole("button", { name: "I finished it" }).click();
  await expect(toasts(page)).toContainText("Marked “Middlemarch” as read");
  await expect(onStage(page, "No book is open")).toBeVisible();

  await toasts(page).getByRole("button", { name: "Undo" }).click();
  await expect(onStage(page, "Middlemarch")).toBeVisible();
  await expect(stage(page)).toContainText("Page 160 of 300");
});

test("a failed finish says so", async ({ page }) => {
  await setupAdmin(page);
  await open(page, "Middlemarch", "2026-01-01");
  await page.route("**/api/v1/reading/books/*/finish", (route) =>
    route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({
        error: { code: "internal_error", message: "Something broke" },
      }),
    }),
  );
  await page.goto("/today");

  await stage(page).getByRole("button", { name: "I finished it" }).click();
  await expect(toasts(page).locator(".bg-danger")).toContainText(
    "Something went wrong. Please try again.",
  );
  await expect(onStage(page, "Middlemarch")).toBeVisible();
});

test("borrowed books say who they are borrowed from", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Buddenbrooks",
    borrowedFrom: { name: "Sophie" },
    borrowedOn: "2026-10-28",
  });
  await setStatus(page.request, book.id, "reading");
  await page.goto("/today");

  await expect(stage(page)).toContainText("Borrowed from Sophie");
});

// What comes in above would push the buttons away from under a finger.
for (const late of ["statistics", "loans/lent"]) {
  test(`Today offers no tap until ${late} is there`, async ({ page }) => {
    await setupAdmin(page);
    await open(page, "Middlemarch", "2026-01-01");
    const answer = Promise.withResolvers<void>();
    await page.route(`**/api/v1/${late}?*`, async (route) => {
      await answer.promise;
      await route.continue();
    });
    await page.goto("/today");
    const button = page.getByText("I finished it");
    await expect(button).toBeAttached();
    await expect(button).toBeHidden();

    answer.resolve();
    await expect(button).toBeVisible();
  });
}

test("Today does not wait for statistics that fail", async ({ page }) => {
  await setupAdmin(page);
  await page.route("**/api/v1/statistics?*", (route) =>
    route.fulfill({ status: 503 }),
  );
  await page.goto("/today");
  // Well before the last of the retries.
  await expect(onStage(page, "No book is open")).toBeVisible({ timeout: 3000 });
});

test("an overdue loan is given more time, and that is undone", async ({
  page,
}) => {
  await stopClock(page, december);
  await setupAdmin(page);
  await lendOverdue(page, "Der Schwarm");
  await page.goto("/today");

  const section = needs(page);
  await expect(section).toContainText("Lena still has Der Schwarm");
  await expect(section).toContainText("15 days late");
  await section.getByRole("button", { name: /More time/ }).click();
  await page.getByRole("menuitem", { name: "Two more weeks" }).click();
  await expect(section).toContainText("Lena has more time");
  await expect(section).toContainText("Der Schwarm is due back on December 29");
  await section.getByRole("button", { name: /Undo/ }).click();
  await expect(section).toContainText("Lena still has Der Schwarm");

  await section.getByRole("button", { name: /More time/ }).click();
  await page.getByRole("menuitem", { name: "One more week" }).click();
  await page.reload();
  await expect(needs(page)).toContainText(
    "Nothing. Everything lent out is still in time.",
  );
});

test("Undo leaves a due day alone that was changed meanwhile", async ({
  page,
}) => {
  await stopClock(page, december);
  await setupAdmin(page);
  const loan = await lendOverdue(page, "Der Schwarm");
  await page.goto("/today");
  await needs(page)
    .getByRole("button", { name: /More time/ })
    .click();
  await page.getByRole("menuitem", { name: "One more week" }).click();
  await expect(needs(page)).toContainText("Lena has more time");
  await page.request.patch(`/api/v1/loans/${loan.id}`, {
    data: { dueOn: "2027-03-01" },
  });

  await needs(page).getByRole("button", { name: /Undo/ }).click();
  await expect(toasts(page)).toContainText("changed this loan meanwhile");
  const lent = await page.request.get("/api/v1/loans/lent");
  expect((await lent.json()).items[0].dueOn).toBe("2027-03-01");
});

test("Undo of a return leaves a return of another day alone", async ({
  page,
}) => {
  await stopClock(page, december);
  await setupAdmin(page);
  const loan = await lendOverdue(page, "Der Schwarm");
  await page.goto("/today");
  await needs(page)
    .getByRole("button", { name: /It's back/ })
    .click();
  const undo = needs(page).getByRole("button", { name: /Undo/ });
  await expect(undo).toBeVisible();
  await page.request.patch(`/api/v1/loans/${loan.id}`, {
    data: { endedOn: "2026-12-01" },
  });

  await undo.click();
  await expect(toasts(page)).toContainText("changed this loan meanwhile");
  const lent = await page.request.get("/api/v1/loans/lent");
  expect((await lent.json()).items).toHaveLength(0);
});

test("a book given back and one lent out, lent first", async ({ page }) => {
  await stopClock(page, december);
  await setupAdmin(page);
  await createBook(page, {
    title: "Stoner",
    borrowedFrom: { name: "Sophie" },
    borrowedOn: "2026-10-01",
    borrowedDueOn: "2026-11-01",
  });
  await lendOverdue(page, "Der Schwarm");
  await page.goto("/today");

  await expect(needs(page).getByRole("listitem").first()).toContainText(
    "Lena still has Der Schwarm",
  );
  await expect(needs(page)).toContainText("You still have Sophie’s Stoner");
  await needs(page)
    .getByRole("button", { name: /Given back/ })
    .click();
  await expect(needs(page).getByRole("button", { name: /Undo/ })).toBeVisible();
});

test("the goal says how one stands, and in December the next is set", async ({
  page,
}) => {
  const now = await stopClock(page, december);
  await setupAdmin(page);
  await page.request.put(`/api/v1/statistics/goals/${now.getFullYear()}`, {
    data: { books: 12, pages: null },
  });
  await page.goto("/today");

  await expect(needs(page)).toContainText("12 books to your goal");
  await needs(page)
    .getByRole("button", { name: "Set a goal for 2027" })
    .click();
  await expect(page.getByRole("dialog")).toContainText("2027");
});

test("with nothing open the wanted books can be started", async ({ page }) => {
  await setupAdmin(page);
  const wanted = await createBook(page, { title: "Solaris", copy: {} });
  await setStatus(page.request, wanted.id, "want");
  await page.goto("/today");

  await expect(onStage(page, "No book is open")).toBeVisible();
  await stage(page).getByRole("button", { name: /Start/ }).click();
  await expect(onStage(page, "Solaris")).toBeVisible();
});

test("a household of one has no Reading at home and no Lately", async ({
  page,
}) => {
  await setupAdmin(page);
  await createBook(page, { title: "Dune", copy: {} });
  await page.goto("/today");

  await expect(
    page.getByRole("region", { name: "New on the shelves" }),
  ).toContainText("Dune");
  await expect(page.getByRole("region", { name: "Lately" })).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "Reading at home" }),
  ).toHaveCount(0);
});

test("Today shows what the others are reading and did lately", async ({
  page,
  playwright,
  baseURL,
}) => {
  await setupAdmin(page);
  const dune = await createBook(page, { title: "Dune", copy: {} });
  const hobbit = await createBook(page, { title: "The Hobbit", copy: {} });
  const member = await createMember(page);
  const ben = await playwright.request.newContext({ baseURL });
  await signIn(ben, member);
  await setStatus(ben, hobbit.id, "reading");
  await finishBook(ben, dune.id, today());
  await rateBook(ben, dune.id, 5, "Unforgettable desert epic.");
  await ben.dispose();
  await page.goto("/today");

  await expect(
    page.getByRole("region", { name: "Reading at home" }),
  ).toContainText("The Hobbit");
  const lately = page.getByRole("region", { name: "Lately" });
  // One line for each person.
  await expect(lately.getByRole("listitem")).toHaveCount(2);
  await lately.getByRole("button", { name: "Show all" }).click();
  await expect(lately).toContainText("Ben finished Dune");
  await expect(lately.getByRole("img", { name: "5 of 5 stars" })).toBeVisible();
  await expect(lately).toContainText("Unforgettable desert epic.");
  await expect(lately).toContainText(/You added .* and .*/);
});

const addBook = (page: Page) =>
  page.getByRole("link", { name: "Add a book you are reading" });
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

test("a book added as one you are reading is being read", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/today");

  await addBook(page).click();
  const dialog = addDialog(page);
  await dialog.getByRole("tab", { name: "Enter by hand" }).click();
  await expect(dialog.getByRole("radio", { name: /^Borrowed/ })).toBeChecked();
  await expect(dialog).toContainText("Starts as “Reading” today.");
  await dialog.getByLabel("Title", { exact: true }).fill("Field Notes");
  await dialog.getByRole("radio", { name: "In our library" }).check();
  await dialog.getByRole("button", { name: "Add", exact: true }).click();

  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/today$/);
  await expect(onStage(page, "Field Notes")).toBeVisible();
});

test("a wanted book added as one you are reading is started", async ({
  page,
}) => {
  await setupAdmin(page);
  await createBook(page, {
    title: "Fantastic Mr. Fox",
    isbns: ["9780140328721"],
    wantToRead: true,
  });
  await page.goto("/today");
  await addBook(page).click();
  await lookUp(page, "9780140328721");
  const dialog = addDialog(page);
  await dialog.getByRole("radio", { name: /reading list/i }).check();
  await expect(dialog).toContainText("Starts as “Reading” today.");
  await dialog.getByRole("button", { name: "Add to this book" }).click();

  await expect(dialog).toBeHidden();
  await expect(onStage(page, "Fantastic Mr. Fox")).toBeVisible();
});

test("a finished book added as one you are reading stays finished", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Fantastic Mr. Fox",
    isbns: ["9780140328721"],
    copy: {},
  });
  await finishBook(page.request, book.id, null);
  await page.goto("/today");
  await addBook(page).click();
  await lookUp(page, "9780140328721");
  const dialog = addDialog(page);
  await dialog.getByRole("radio", { name: "In our library" }).check();
  await expect(dialog).not.toContainText("Starts as “Reading” today.");
  await dialog.getByRole("button", { name: "Add another copy" }).click();

  await expect(toasts(page)).toContainText("already has a reading status");
  await expect(onStage(page, "No book is open")).toBeVisible();
});
