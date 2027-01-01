import type { Locator, Page } from "@playwright/test";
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
  closeMoment,
  finishBook,
  holdEdge,
  moment,
  notFinished,
  rateBook,
  setStatus,
  signIn,
  today,
} from "../reading.ts";
import { toasts } from "../toast.ts";

const stage = (page: Page) =>
  page.getByRole("region", { name: "Books you are reading" });
const goal = (page: Page) => page.getByRole("region", { name: "Reading goal" });
const bell = (page: Page) =>
  page.getByRole("button", { name: /things? needs? you$/ });
const needs = (page: Page) => page.getByRole("dialog", { name: "Needs you" });
/** Opens Today and, behind its bell, what waits there. */
async function openNeeds(page: Page) {
  await page.goto("/today");
  await bell(page).click();
}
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

test("a pace of less than a page a day is not said", async ({ page }) => {
  const now = await stopClock(page, december);
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Middlemarch",
    pageCount: 30,
    copy: {},
  });
  await setStatus(page.request, book.id, "reading", "2026-10-01");
  await addProgress(page.request, book.id, today(now), 20);
  await page.goto("/today");

  await expect(stage(page)).toContainText(/You finish around \w+ \d+\./);
  await expect(stage(page)).not.toContainText("a day");
});

test("the stage meets the top of a short window's sheet", async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await setupAdmin(page);
  await open(page, "Middlemarch", "2026-01-01");
  await page.goto("/today");
  await expect(onStage(page, "Middlemarch")).toBeVisible();

  // The sheet begins 10px below the window's top.
  expect((await stage(page).boundingBox())?.y).toBe(10);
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
  await finished.dblclick();
  await closeMoment(page, "Middlemarch");
  await expect(onStage(page, "Emma")).toBeVisible();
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
  await expect(moment(page, "Middlemarch")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "No book is open", includeHidden: true }),
  ).toBeAttached();

  await notFinished(page, "Middlemarch");
  await expect(onStage(page, "Middlemarch")).toBeVisible();
  await expect(stage(page)).toContainText("Page 160 of 300");
  const year = new Date().getFullYear();
  const statistics = await page.request.get(
    `/api/v1/statistics?year=${year}&today=${today()}`,
  );
  expect((await statistics.json()).allTime).toBe(0);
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
  await createBook(page, { title: "Emma", copy: {} });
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
  await openNeeds(page);

  const section = needs(page);
  await expect(section).toContainText("Lena still has Der Schwarm");
  await expect(section).toContainText("15 days late");
  await section.getByRole("button", { name: /More time/ }).click();
  await page.getByRole("menuitem", { name: "One more week" }).click();
  await expect(section).toContainText("Lena has more time");
  await expect(section).toContainText("Der Schwarm is due back on December 22");
  await section.getByRole("button", { name: /Undo/ }).click();
  await expect(section).toContainText("Lena still has Der Schwarm");

  await section.getByRole("button", { name: /More time/ }).click();
  await page.getByRole("menuitem", { name: "One more week" }).click();
  await page.reload();
  await expect(goal(page)).toBeVisible();
  await expect(bell(page)).toHaveCount(0);
});

/** A change that the page hears of by itself ends its offer of an Undo. */
const loansRefreshed = (page: Page) =>
  page.waitForResponse(
    (res) =>
      res.url().includes("/loans/lent") && res.request().method() === "GET",
  );

test("Undo leaves a due day alone that was changed meanwhile", async ({
  page,
}) => {
  await stopClock(page, december);
  await setupAdmin(page);
  const loan = await lendOverdue(page, "Der Schwarm");
  await openNeeds(page);
  await needs(page)
    .getByRole("button", { name: /More time/ })
    .click();
  const refreshed = loansRefreshed(page);
  await page.getByRole("menuitem", { name: "One more week" }).click();
  await expect(needs(page)).toContainText("Lena has more time");
  await refreshed;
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
  await openNeeds(page);
  const refreshed = loansRefreshed(page);
  await needs(page)
    .getByRole("button", { name: /It's back/ })
    .click();
  const undo = needs(page).getByRole("button", { name: /Undo/ });
  await expect(undo).toBeVisible();
  await refreshed;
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
  await openNeeds(page);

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

  await expect(goal(page)).toContainText("12 books to your goal");
  await goal(page).getByRole("button", { name: "Set a goal for 2027" }).click();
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

test("a household of one sees no other readers and no Lately", async ({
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
    page.getByRole("region", { name: "What the others are reading" }),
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
    page.getByRole("region", { name: "What the others are reading" }),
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
  page.getByRole("button", { name: "Add a book you are reading" });
const addDialog = (page: Page) =>
  page.getByRole("dialog", { name: "Find or add" });

async function enterByHand(page: Page, title: string) {
  // The catalogues' answer would draw the rows anew under the click.
  await page.route("**/api/v1/metadata/**", (route) => route.abort());
  await addBook(page).click();
  const dialog = addDialog(page);
  await dialog.getByRole("combobox", { name: "Find or add" }).fill(title);
  await dialog.getByRole("option", { name: /by hand/ }).click();
  return dialog;
}

test("a book added as one you are reading is being read", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/today");

  const dialog = await enterByHand(page, "Field Notes");
  await expect(dialog.getByRole("radio", { name: /^Borrowed/ })).toBeChecked();
  await expect(
    dialog.getByRole("switch", { name: "I am reading it" }),
  ).toBeChecked();
  await dialog.getByText("It is ours", { exact: true }).click();
  await dialog.getByRole("button", { name: "Add to your library" }).click();

  await expect(
    dialog.getByRole("heading", { name: "In your library" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/today$/);
  await expect(onStage(page, "Field Notes")).toBeVisible();
});

/** The card of a found book, which may be the volume one has. */
async function addFoundFox(page: Page) {
  await addBook(page).click();
  const dialog = addDialog(page);
  await dialog
    .getByRole("combobox", { name: "Find or add" })
    .fill("9780140328721");
  await dialog
    .getByRole("option", { name: /Fantastic Mr. Fox/ })
    .first()
    .click();
  await dialog.getByRole("radio", { name: /Band 2/ }).check();
  await dialog.getByText("One more copy", { exact: true }).click();
  return dialog;
}

const volume = (page: Page) =>
  createBook(page, {
    title: "Fantastic Mr. Fox (Band 2)",
    authors: ["Roald Dahl"],
    copy: {},
  });

test("a wanted book added as one you are reading is started", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await volume(page);
  await setStatus(page.request, book.id, "want");
  await page.goto("/today");

  const dialog = await addFoundFox(page);
  await expect(
    dialog.getByRole("switch", { name: "I am reading it" }),
  ).toBeChecked();
  await dialog.getByRole("button", { name: "Add to your library" }).click();

  await expect(
    dialog.getByRole("heading", { name: /is in your library/ }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(onStage(page, "Fantastic Mr. Fox (Band 2)")).toBeVisible();
});

test("a finished book added as one you are reading stays finished", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await volume(page);
  await finishBook(page.request, book.id, null);
  await page.goto("/today");

  const dialog = await addFoundFox(page);
  await expect(
    dialog.getByRole("switch", { name: "I am reading it" }),
  ).toHaveCount(0);
  await dialog.getByRole("button", { name: "Add to your library" }).click();

  await expect(
    dialog.getByRole("heading", { name: /is in your library/ }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(onStage(page, "No book is open")).toBeVisible();
});

/** How well the text of an element reads on what it stands on, as 1 to 21. */
const contrast = (element: Locator) =>
  element.evaluate((node) => {
    const canvas = document.createElement("canvas");
    const pen = canvas.getContext("2d", { willReadFrequently: true });
    if (!pen) throw new Error("no canvas");
    const layers: string[] = [];
    for (let at: Element | null = node; at; at = at.parentElement) {
      layers.unshift(getComputedStyle(at).backgroundColor);
    }
    const paint = (colors: string[]) => {
      for (const color of colors) {
        pen.fillStyle = color;
        pen.fillRect(0, 0, 1, 1);
      }
      const [r = 0, g = 0, b = 0] = [...pen.getImageData(0, 0, 1, 1).data].map(
        (value) => {
          const v = value / 255;
          return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        },
      );
      return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05;
    };
    const below = paint(layers);
    const text = paint([getComputedStyle(node).color]);
    return Math.max(below, text) / Math.min(below, text);
  });

for (const colorScheme of ["light", "dark"] as const) {
  test(`what shows on the stage can be read, ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await setupAdmin(page);
    const book = await open(page, "Middlemarch", "2026-01-01");
    await addProgress(page.request, book.id, today(), 100);
    await page.route("**/api/v1/reading/books/*/progress", (route) =>
      route.fulfill({ status: 500 }),
    );
    await page.goto("/today");

    await holdEdge(stage(page).getByRole("slider"), 0.1);
    const bubble = stage(page).locator(".bg-ink.animate-pop");
    await expect(bubble).toBeVisible();
    expect(await contrast(bubble)).toBeGreaterThan(4.5);
    await page.mouse.up();
    const retry = stage(page).getByRole("button", { name: "Try again" });
    await expect(retry).toBeVisible();
    // Not while it is still fading in.
    await expect.poll(() => contrast(retry)).toBeGreaterThan(4.5);
    await retry.hover();
    await expect.poll(() => contrast(retry)).toBeGreaterThan(4.5);
  });
}

test("a book that comes back to the stage by itself takes no press at once", async ({
  page,
}) => {
  await setupAdmin(page);
  await open(page, "Emma", "2026-01-01");
  await open(page, "Middlemarch", "2026-01-01");
  await page.goto("/today");
  await stage(page).getByRole("button", { name: "Show Emma" }).click();
  await stage(page).getByRole("button", { name: "I finished it" }).click();
  await expect(moment(page, "Emma")).toBeVisible();
  // Past the moment in which the first change swallows presses.
  await page.waitForTimeout(1600);

  let finishes = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/finish")) finishes++;
  });
  await notFinished(page, "Emma");
  await expect(onStage(page, "Emma")).toBeVisible();
  await stage(page).getByRole("button", { name: "I finished it" }).click();
  await page.waitForTimeout(500);
  expect(finishes).toBe(0);
});

/** Holds back the changes of loans until `answer` is called. */
async function holdLoanChanges(page: Page) {
  const held = Promise.withResolvers<void>();
  const sent: string[] = [];
  await page.route("**/api/v1/loans/*", async (route) => {
    if (route.request().method() === "PATCH") {
      sent.push(route.request().postData() ?? "");
      await held.promise;
    }
    await route.fallback();
  });
  return { sent, answer: () => held.resolve() };
}

test("one change of a loan at a time, and the focus stays in its row", async ({
  page,
}) => {
  await stopClock(page, december);
  await setupAdmin(page);
  await lendOverdue(page, "Der Schwarm");
  await openNeeds(page);
  const section = needs(page);
  const moreTime = section.getByRole("button", { name: /More time/ });

  const first = await holdLoanChanges(page);
  await moreTime.click();
  await page.getByRole("menuitem", { name: "One more week" }).click();
  await expect(moreTime).toHaveAttribute("aria-busy", "true");
  await moreTime.click({ force: true });
  await expect(page.getByRole("menuitem")).toHaveCount(0);
  first.answer();
  await expect(section).toContainText("Lena has more time");
  expect(first.sent).toHaveLength(1);

  await page.unrouteAll({ behavior: "wait" });
  const second = await holdLoanChanges(page);
  const undo = section.getByRole("button", { name: /Undo/ });
  await undo.focus();
  await page.keyboard.press("Enter");
  await expect(undo).toHaveAttribute("aria-busy", "true");
  await page.keyboard.press("Enter");
  second.answer();
  await expect(
    section.getByRole("button", { name: /It's back/ }),
  ).toBeFocused();
  expect(second.sent).toHaveLength(1);
  await expect(toasts(page)).not.toContainText("changed this loan");
});

test("a late loan gets a month more, or a day of one's own", async ({
  page,
}) => {
  await stopClock(page, december);
  await setupAdmin(page);
  await lendOverdue(page, "Der Schwarm");
  await openNeeds(page);
  const section = needs(page);
  const moreTime = section.getByRole("button", { name: /More time/ });
  const undo = section.getByRole("button", { name: /Undo/ });
  await moreTime.click();
  await expect(page.getByRole("menuitem")).toHaveText([
    "One more week",
    "One more month",
    "Pick a day",
  ]);
  await page.getByRole("menuitem", { name: "One more month" }).click();
  await expect(section).toContainText("is due back on Jan 15, 2027");
  await undo.click();

  await moreTime.click();
  await page.getByRole("menuitem", { name: "Pick a day" }).click();
  const day = section.getByLabel("Back by");
  await expect(day).toBeFocused();
  // In the place of the button that opened it.
  await expect(moreTime).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(moreTime).toBeFocused();

  await moreTime.click();
  await page.getByRole("menuitem", { name: "Pick a day" }).click();
  await day.fill("2026-11-01");
  await page.keyboard.press("Enter");
  await expect(section).toContainText("Choose a day from");
  await day.fill("2027-03-05");
  await page.keyboard.press("Enter");
  await expect(section).toContainText("is due back on Mar 5, 2027");
  await expect(undo).toBeFocused();
});

test("the focus goes beside a row whose offer ends", async ({ page }) => {
  await setupAdmin(page);
  await lendOverdue(page, "Der Schwarm");
  await openNeeds(page);
  const section = needs(page);
  await section.getByRole("button", { name: /More time/ }).click();
  await page.getByRole("menuitem", { name: "One more week" }).click();
  const undo = section.getByRole("button", { name: /Undo/ });
  await undo.focus();

  await expect(undo).toHaveCount(0, { timeout: 10_000 });
  // The last one is done with.
  await expect(needs(page)).toHaveCount(0);
  await expect(page.locator("body")).not.toBeFocused();
});

test("Undo without a connection says why and keeps the offer", async ({
  page,
}) => {
  await stopClock(page, december);
  await setupAdmin(page);
  await lendOverdue(page, "Der Schwarm");
  await openNeeds(page);
  await needs(page)
    .getByRole("button", { name: /More time/ })
    .click();
  await page.getByRole("menuitem", { name: "One more week" }).click();
  const undo = needs(page).getByRole("button", { name: /Undo/ });
  await expect(undo).toBeVisible();

  await page.context().setOffline(true);
  await undo.click();
  await expect(toasts(page).locator(".bg-danger")).toBeVisible();
  await expect(undo).toBeVisible();
  await page.context().setOffline(false);
  await undo.click();
  await expect(needs(page)).toContainText("Lena still has Der Schwarm");
});

test("a household where nothing happened has no bare headings", async ({
  page,
}) => {
  await setupAdmin(page);
  await createMember(page);
  const asked = ["household/current", "household/activity"].map((path) =>
    page.waitForResponse((response) => response.url().includes(path)),
  );
  await page.goto("/today");
  await Promise.all(asked);

  await expect(goal(page)).toBeVisible();
  await expect(bell(page)).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Lately" })).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "What the others are reading" }),
  ).toHaveCount(0);
});

test("Lately says the year of what is from another one", async ({ page }) => {
  const year = new Date().getFullYear();
  await stopClock(page, new Date(year + 1, 5, 10, 12));
  await setupAdmin(page);
  await createMember(page);
  await createBook(page, { title: "Dune", copy: {} });
  await page.goto("/today");

  await expect(page.getByRole("region", { name: "Lately" })).toContainText(
    `${year}`,
  );
});

test("a failed fetch in the background leaves the page as it is", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await open(page, "Middlemarch", "2026-01-01");
  await addProgress(page.request, book.id, today(), 100);
  await page.goto("/today");
  await expect(onStage(page, "Middlemarch")).toBeVisible();

  let failures = 0;
  await page.route("**/api/v1/reading/current", (route) => {
    failures++;
    return route.fulfill({ status: 503 });
  });
  await stage(page).getByRole("button", { name: "Log pages" }).click();
  await page.getByRole("dialog").getByLabel("I am on page").fill("150");
  await page.keyboard.press("Enter");
  // The last of the retries.
  await expect.poll(() => failures, { timeout: 20_000 }).toBeGreaterThan(3);
  await page.waitForTimeout(500);
  await expect(onStage(page, "Middlemarch")).toBeVisible();
});

test("two reminders to one person say which book each is about", async ({
  page,
}) => {
  await setupAdmin(page);
  const lena = await lendOverdue(page, "Der Schwarm");
  const book = await createBook(page, { title: "Emma", copy: {} });
  await lendCopy(
    page,
    book.copies[0]?.id ?? "",
    { id: lena.contact.id },
    "2026-10-02",
    "2026-11-30",
  );
  await openNeeds(page);

  for (const title of ["Der Schwarm", "Emma"]) {
    await expect(
      needs(page).getByRole("button", { name: `Remind Lena: ${title}` }),
    ).toBeVisible();
  }
});

test("a long title keeps clear of the other open books", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "the books stand side by side on wide screens only");
  await setupAdmin(page);
  for (const title of ["Emma", "Dune", "Momo", "Solaris", "Stoner"]) {
    await open(page, title, "2026-01-01");
  }
  await open(
    page,
    "The Extraordinary and Entirely Unabridged Adventures of a Household Library and its Keepers",
    "2026-01-01",
  );
  await page.goto("/today");
  const title = stage(page).getByRole("heading", { level: 1 });
  const other = stage(page).getByRole("button", { name: /^Show / });

  for (const width of [900, 1100, 1200, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const head = await title.boundingBox();
    for (const button of await other.all()) {
      const box = await button.boundingBox();
      if (!head || !box) throw new Error("not on the page");
      const apart =
        box.x >= head.x + head.width ||
        box.x + box.width <= head.x ||
        box.y >= head.y + head.height ||
        box.y + box.height <= head.y;
      expect(apart, `at ${width} px`).toBe(true);
    }
    await page.screenshot({
      path: `test-results/long-title-${width}.png`,
    });
  }
});
