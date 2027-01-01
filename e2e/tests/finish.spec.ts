import type { Locator, Page } from "@playwright/test";
import { buildEpub } from "../../apps/server/src/test/epub.ts";
import { actionTimes } from "../../packages/core/src/action.ts";
import {
  addFile,
  createBook,
  createLocation,
  importAudiobook,
} from "../catalogue.ts";
import { december, expect, setupAdmin, stopClock, test } from "../fixtures.ts";
import { addProgress, finishBook, setStatus, today } from "../reading.ts";
import { toasts } from "../toast.ts";

const yourReading = (page: Page) =>
  page.getByRole("region", { name: "Reading", exact: true });
const moment = (page: Page, title = "Dune") =>
  page.getByRole("dialog", { name: `You finished ${title}` });
const stage = (page: Page) =>
  page.getByRole("region", { name: "Books you are reading" });
const press = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).click();
const finished = (page: Page) =>
  yourReading(page).getByRole("button", { name: "Finished", exact: true });

async function readingOf(page: Page, bookId: string) {
  const res = await page.request.get(`/api/v1/reading/books/${bookId}`);
  return (await res.json()).current;
}

async function reading(page: Page, title = "Dune", pageCount = 896) {
  const book = await createBook(page, { title, pageCount, copy: {} });
  await setStatus(page.request, book.id, "reading", "2026-11-03");
  return book;
}

async function open(page: Page, title = "Dune") {
  await setupAdmin(page);
  const book = await reading(page, title);
  await page.goto(`/books/${book.id}`);
  return book;
}

test.beforeEach(async ({ page }) => {
  await stopClock(page, december);
});

test("finishing on the book's page opens the moment", async ({ page }) => {
  const book = await open(page);
  await finished(page).click();

  const window = moment(page);
  await expect(window).toContainText("896 pages since November 3");
  await expect(window).toContainText("1 book in 2026");
  await expect(
    window.getByRole("button", { name: "Finished today" }),
  ).toBeVisible();
  expect((await readingOf(page, book.id)).status).toBe("read");

  await window.getByRole("radio", { name: "4 of 5 stars" }).check();
  await expect(
    window.getByRole("status").filter({ hasText: "Saved" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(window).toBeHidden();
  await expect(
    yourReading(page).getByRole("radio", { name: "4 of 5 stars" }),
  ).toBeChecked();
});

test("finishing from Today and with the last page opens the same window", async ({
  page,
}) => {
  await setupAdmin(page);
  await reading(page, "Emma", 300);
  await page.goto("/today");
  await stage(page).getByRole("button", { name: "I finished it" }).click();
  await expect(moment(page, "Emma")).toBeVisible();
  await moment(page, "Emma")
    .getByRole("button", { name: "Done", exact: true })
    .click();

  const book = await reading(page, "Dune", 300);
  await addProgress(page.request, book.id, today(december), 100);
  await page.goto(`/books/${book.id}`);
  await press(page, "Update progress");
  const dialog = page.getByRole("dialog", { name: "Update progress" });
  await dialog.getByLabel("I am on page").fill("300");
  await page.keyboard.press("Enter");
  await expect(moment(page)).toBeVisible();
});

test("the end in the player opens the moment", async ({
  page,
  audiobookDir,
  isMobile,
}) => {
  await setupAdmin(page);
  const book = await importAudiobook(page, audiobookDir, "Two Files", [
    "01 one.mp3",
    "02 two.mp3",
  ]);
  await setStatus(page.request, book.id, "reading", today(december));
  await page.goto(`/books/${book.id}`);
  await page
    .getByRole("button", { name: /^(Listen|Continue listening)$/ })
    .click();
  const bar = page.getByRole("region", { name: "Audiobook player" });
  await expect(bar).toBeVisible();
  let player = bar;
  if (isMobile) {
    await bar.getByRole("button", { name: "Show the player controls" }).click();
    player = page.getByRole("dialog", { name: "Two Files" });
  }
  // The two files last seconds, which play to their end by themselves.
  await player.getByRole("button", { name: "Finish book" }).click();

  await expect(moment(page, "Two Files")).toBeVisible();
  expect((await readingOf(page, book.id)).endedOn).toBe(today(december));
});

test("a note that cannot be saved is told and comes back", async ({ page }) => {
  await open(page);
  await page.route("**/api/v1/reading/books/*/review", (route) =>
    route.fulfill({ status: 500 }),
  );
  await finished(page).click();
  const window = moment(page);
  const note = window.getByRole("textbox", { name: /^A note about it/ });
  await note.fill("Spice.");
  await note.blur();
  await expect(window.getByRole("alert")).toBeVisible();
  await expect(note).toHaveValue("Spice.");

  await window.getByRole("button", { name: "Close" }).click();
  await expect(toasts(page)).toContainText("Your note on Dune was not saved.");
  await page.unroute("**/api/v1/reading/books/*/review");
  await toasts(page).getByRole("button", { name: "Open again" }).click();
  await expect(note).toHaveValue("Spice.");
  await expect(
    window.getByRole("status").filter({ hasText: "Saved" }),
  ).toBeVisible();
  await window.getByRole("button", { name: "Done", exact: true }).click();
  await expect(yourReading(page)).toContainText("Spice.");
});

test("only a book in two forms shows how it was read", async ({ page }) => {
  await setupAdmin(page);
  const room = await createLocation(page, "Living room");
  const book = await createBook(page, {
    title: "Dune",
    copy: { format: "paperback", locationId: room.id },
  });
  await addFile(page, book.id, {
    name: "dune.epub",
    mimeType: "application/epub+zip",
    buffer: Buffer.from(buildEpub({ title: "Dune" })),
  });
  await setStatus(page.request, book.id, "reading", today(december));
  await page.goto(`/books/${book.id}`);
  await finished(page).click();
  const forms = moment(page).getByRole("group", {
    name: "How did you read it?",
  });
  await forms.getByRole("button", { name: "E-book" }).click();
  await expect
    .poll(async () => (await readingOf(page, book.id)).format)
    .toBe("ebook");

  await page.keyboard.press("Escape");
  const other = await reading(page, "Emma");
  await page.goto(`/books/${other.id}`);
  await finished(page).click();
  await expect(moment(page, "Emma")).toBeVisible();
  await expect(
    moment(page, "Emma").getByRole("group", { name: "How did you read it?" }),
  ).toHaveCount(0);
});

test("the day is changed where it stands", async ({ page }) => {
  const book = await open(page);
  await finished(page).click();
  const window = moment(page);
  await window.getByRole("button", { name: "Finished today" }).click();
  await page.getByRole("menuitem", { name: "Yesterday" }).click();
  await expect(
    window.getByRole("button", { name: "Finished yesterday" }),
  ).toBeFocused();
  await expect
    .poll(async () => (await readingOf(page, book.id)).endedOn)
    .toBe("2026-12-14");

  await window.getByRole("button", { name: "Finished yesterday" }).click();
  await page.getByRole("menuitem", { name: "Another day" }).click();
  const field = window.locator('input[type="date"]');
  await field.fill("2026-12-01");
  await field.press("Enter");
  await expect(
    window.getByRole("button", { name: "Finished December 1" }),
  ).toBeVisible();

  await window.getByRole("button", { name: "Finished December 1" }).click();
  await page.getByRole("menuitem", { name: "I do not remember" }).click();
  await expect(
    window.getByRole("button", { name: "Day not known" }),
  ).toBeVisible();
  await expect(window).not.toContainText("book in 2026");
  await expect
    .poll(async () => (await readingOf(page, book.id)).endedOn)
    .toBeNull();
});

test("not finished yet brings back the page", async ({ page }) => {
  await setupAdmin(page);
  const book = await reading(page);
  await addProgress(page.request, book.id, today(december), 412);
  await page.goto(`/books/${book.id}`);
  await finished(page).click();
  await press(page, "Not finished yet");

  await expect(moment(page)).toBeHidden();
  await expect(yourReading(page)).toContainText("of 896");
  await expect
    .poll(async () => (await readingOf(page, book.id)).status)
    .toBe("reading");
  expect((await readingOf(page, book.id)).page).toBe(412);
});

test("done can start the next book", async ({ page }) => {
  await setupAdmin(page);
  const next = await createBook(page, { title: "Dune Messiah", copy: {} });
  await setStatus(page.request, next.id, "want");
  await reading(page);
  await page.goto("/today");
  await stage(page).getByRole("button", { name: "I finished it" }).click();
  const window = moment(page);
  const cover = window.getByRole("button", { name: /^Dune Messiah/ });
  await cover.click();
  await expect(cover).toHaveAttribute("aria-pressed", "true");
  await cover.click();
  await expect(
    window.getByRole("button", { name: "Done", exact: true }),
  ).toBeVisible();
  await cover.click();
  await window
    .getByRole("button", { name: "Done, and start Dune Messiah" })
    .click();

  await expect(
    stage(page).getByRole("heading", { level: 1, name: "Dune Messiah" }),
  ).toBeVisible();
});

test("closing keeps the focus in place and starts nothing", async ({
  page,
}) => {
  await setupAdmin(page);
  const next = await createBook(page, { title: "Dune Messiah", copy: {} });
  await setStatus(page.request, next.id, "want");
  const book = await reading(page);
  await page.goto(`/books/${book.id}`);
  const read = page
    .getByRole("group", { name: "Reading status" })
    .getByRole("button", { name: "Read", exact: true });
  await read.click();
  const window = moment(page);
  await window.getByRole("button", { name: /^Dune Messiah/ }).click();
  for (let i = 0; i < 16; i++) {
    await page.keyboard.press("Tab");
    expect(
      await window.evaluate((dialog) =>
        dialog.contains(document.activeElement),
      ),
    ).toBe(true);
  }
  await window.getByRole("button", { name: "Close" }).click();
  await expect(read).toBeFocused();
  expect((await readingOf(page, next.id)).status).toBe("want");
});

test("a late answer does not open the window over another page", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await reading(page);
  await page.goto(`/books/${book.id}`);
  const answer = Promise.withResolvers<void>();
  await page.route("**/api/v1/reading/books/*/finish", async (route) => {
    await answer.promise;
    await route.continue();
  });
  await finished(page).click();
  await page.getByRole("link", { name: "Library" }).first().click();
  await expect(page).toHaveURL(/\/library/);
  answer.resolve();

  await expect(toasts(page)).toContainText("Marked “Dune” as read");
  await expect(moment(page)).toHaveCount(0);
  await toasts(page).getByRole("button", { name: "Rate" }).click();
  await expect(moment(page)).toBeVisible();
});

test("a book finished earlier is edited without goal and next", async ({
  page,
}) => {
  const book = await open(page);
  await finished(page).click();
  await press(page, "Done");
  await press(page, "Rating, note, format and dates");

  const window = page.getByRole("dialog", { name: "Dune" });
  await window.getByRole("radio", { name: "5 of 5 stars" }).check();
  await window
    .getByRole("textbox", { name: /^A note about it/ })
    .fill("Worms.");
  await expect(window).not.toContainText("book in 2026");
  await window.getByRole("button", { name: "Done", exact: true }).click();

  await expect(yourReading(page)).toContainText("Worms.");
  expect((await readingOf(page, book.id)).rating).toBe(5);
});

test("a read is edited from the journal and from the book's history", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await finishBook(page.request, book.id, "2025-03-04");
  await setStatus(page.request, book.id, "reading", today(december));
  await page.goto(`/books/${book.id}`);
  await yourReading(page)
    .getByRole("button", { name: "Finished on Mar 4, 2025" })
    .click();
  const window = page.getByRole("dialog", { name: "Dune" });
  await window.getByRole("radio", { name: "3 of 5 stars" }).check();
  await expect(
    window.getByRole("status").filter({ hasText: "Saved" }),
  ).toBeVisible();
  await window.getByRole("button", { name: "Done", exact: true }).click();

  await finishBook(page.request, book.id, today(december));
  await page.addInitScript(() =>
    localStorage.setItem("journal.asList", "true"),
  );
  await page.goto("/journal");
  await page
    .getByRole("button", { name: "Rating, note, format and dates: Dune" })
    .first()
    .click();
  await expect(window).toBeVisible();
  await window.getByRole("button", { name: /^Finished / }).click();
  await page.getByRole("menuitem", { name: "Another day" }).click();
  await expect(window.locator('input[type="date"]')).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(
    window.getByRole("button", { name: "Finished today" }),
  ).toBeVisible();
});

test("undoing Not finished yet sends the day alone, no amount", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Dune",
    pageCount: 896,
    duration: 3_600_000,
    copy: {},
  });
  await finishBook(page.request, book.id, today(december));
  await page.goto(`/books/${book.id}`);
  await yourReading(page)
    .getByRole("button", { name: "More about your reading status" })
    .click();
  await page.getByRole("menuitem", { name: "Not finished yet" }).click();
  const sent = page.waitForRequest("**/api/v1/reading/books/*/finish");
  await toasts(page).getByRole("button", { name: "Undo" }).click();
  const body = (await sent).postDataJSON();
  expect(body).toMatchObject({ date: today(december) });
  expect(body).not.toHaveProperty("pageCount");
  expect(body).not.toHaveProperty("duration");
});

const noteField = (window: Locator) =>
  window.getByRole("textbox", { name: /^A note about it/ });
const done = (window: Locator) =>
  window.getByRole("button", { name: "Done", exact: true });
const star = (window: Locator, rating: number) =>
  window.getByRole("radio", { name: `${rating} of 5 stars` });
const reviews = "**/api/v1/reading/books/*/review";
const states = /\/api\/v1\/reading\/books\/[^/]+$/;

/** Holds every request to `url` until it is answered here. */
async function hold(page: Page, url: string | RegExp, method = "POST") {
  const answer = Promise.withResolvers<number>();
  await page.route(url, async (route) => {
    if (route.request().method() !== method) return route.fallback();
    const status = await answer.promise;
    if (status === 200) return route.fallback();
    await route.fulfill({ status });
  });
  return answer.resolve;
}

async function journalList(page: Page) {
  await page.addInitScript(() =>
    localStorage.setItem("journal.asList", "true"),
  );
  await page.goto("/journal");
  return page
    .getByRole("button", { name: "Rating, note, format and dates: Dune" })
    .first();
}

test("a read that is still being fetched opens nothing over another page", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await finishBook(page.request, book.id, today(december));
  const pencil = await journalList(page);
  const answer = await hold(page, states, "GET");
  await pencil.click();
  await expect(pencil).toHaveAttribute("aria-busy", "true");
  await page.getByRole("link", { name: "Library" }).first().click();
  await expect(page).toHaveURL(/\/library/);
  const answered = page.waitForResponse(states);
  answer(200);
  await answered;
  await page.waitForTimeout(500);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a read that cannot be fetched is said", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await finishBook(page.request, book.id, today(december));
  const pencil = await journalList(page);
  const answer = await hold(page, states, "GET");
  await pencil.click();
  answer(500);
  await expect(toasts(page)).toContainText("“Dune” could not be opened.");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(pencil).not.toHaveAttribute("aria-busy", "true");
});

test("Not finished yet stays open when the note cannot be saved", async ({
  page,
}) => {
  const book = await open(page);
  await page.route(reviews, (route) => route.fulfill({ status: 500 }));
  await finished(page).click();
  const window = moment(page);
  await noteField(window).fill("Spice.");
  await window.getByRole("button", { name: "Not finished yet" }).click();
  await expect(window.getByRole("alert")).toBeVisible();
  await page.waitForTimeout(500);
  await expect(window).toBeVisible();
  await expect(noteField(window)).toHaveValue("Spice.");
  expect((await readingOf(page, book.id)).status).toBe("read");
});

test("a choice that fails after the window closed is told with the book", async ({
  page,
}) => {
  await open(page);
  await finished(page).click();
  const window = moment(page);
  const answer = await hold(page, reviews, "PUT");
  await star(window, 4).check();
  await window.getByRole("button", { name: "Close" }).click();
  answer(500);
  await expect(toasts(page)).toContainText(
    "Your change to “Dune” was not saved.",
  );
});

test("two presses that fail go back to what the server has", async ({
  page,
}) => {
  await open(page);
  await finished(page).click();
  const window = moment(page);
  const answer = await hold(page, reviews, "PUT");
  await star(window, 2).check();
  await star(window, 5).check();
  answer(500);
  await expect(window.getByRole("alert")).toBeVisible();
  await page.waitForTimeout(500);
  await expect(star(window, 2)).not.toBeChecked();
  await expect(star(window, 5)).not.toBeChecked();
});

test("a note that was not saved is still there after its message is gone", async ({
  page,
}) => {
  await open(page);
  await page.route(reviews, (route) => route.fulfill({ status: 500 }));
  await finished(page).click();
  const window = moment(page);
  await noteField(window).fill("Spice.");
  await done(window).click();
  await toasts(page).getByRole("button", { name: "Dismiss" }).click();
  await page.unroute(reviews);
  await press(page, "Rating, note, format and dates");
  const again = page.getByRole("dialog", { name: "Dune" });
  await expect(noteField(again)).toHaveValue("Spice.");
  await done(again).click();
  await expect(yourReading(page)).toContainText("Spice.");
});

test("closing the tab sends the note at once, not behind another save", async ({
  page,
}) => {
  await open(page);
  await finished(page).click();
  const window = moment(page);
  const answer = await hold(page, reviews, "PUT");
  await star(window, 4).check();
  await noteField(window).fill("Spice.");
  const sent = page.waitForRequest(
    (request) => request.postData()?.includes("Spice.") ?? false,
    { timeout: 2000 },
  );
  await page.evaluate(() => globalThis.dispatchEvent(new Event("pagehide")));
  await sent;
  answer(200);
});

test("Done stays in sight, and the note's field grows", async ({
  page,
  isMobile,
}) => {
  if (!isMobile) await page.setViewportSize({ width: 1280, height: 720 });
  await open(page);
  await finished(page).click();
  const window = moment(page);
  await expect(done(window)).toBeInViewport({ ratio: 1 });
  const height = async () => (await noteField(window).boundingBox())?.height;
  const oneLine = await height();
  expect(oneLine).toBeLessThanOrEqual(48);
  await noteField(window).fill("One.\nTwo.\nThree.");
  expect(await height()).toBeGreaterThan(oneLine ?? 0);
  await page.addStyleTag({ content: "html { font-size: 200% }" });
  await expect(done(window)).toBeInViewport({ ratio: 1 });
});

for (const { name, change } of [
  { name: "as it was finished", change: undefined },
  {
    name: "cleared elsewhere",
    change: (page: Page, bookId: string) =>
      page.request.delete(`/api/v1/reading/books/${bookId}`),
  },
  {
    name: "started again elsewhere",
    change: (page: Page, bookId: string) =>
      setStatus(page.request, bookId, "reading", today(december)),
  },
]) {
  test(`Undo in the late answer's message, the book ${name}`, async ({
    page,
  }) => {
    await setupAdmin(page);
    const book = await reading(page);
    await page.goto(`/books/${book.id}`);
    const answer = await hold(page, "**/api/v1/reading/books/*/finish");
    await finished(page).click();
    await page.getByRole("link", { name: "Library" }).first().click();
    await expect(page).toHaveURL(/\/library/);
    answer(200);
    await expect(toasts(page)).toContainText("Marked “Dune” as read");
    await change?.(page, book.id);
    const before = await readingOf(page, book.id);
    const undone = page.waitForResponse((response) =>
      response.url().includes("/reading/books/"),
    );
    await toasts(page).getByRole("button", { name: "Undo" }).click();
    await undone;
    if (change) {
      await expect(toasts(page)).not.toContainText("Marked");
      await expect(toasts(page)).toContainText(/\w/);
      expect(await readingOf(page, book.id)).toEqual(before);
    } else {
      await expect
        .poll(async () => (await readingOf(page, book.id)).status)
        .toBe("reading");
    }
  });
}

test("Not finished yet works in a window opened again", async ({ page }) => {
  const book = await open(page);
  await page.route(reviews, (route) => route.fulfill({ status: 500 }));
  await finished(page).click();
  const window = moment(page);
  await noteField(window).fill("Spice.");
  await done(window).click();
  await page.unroute(reviews);
  await toasts(page).getByRole("button", { name: "Open again" }).click();
  await window.getByRole("button", { name: "Not finished yet" }).click();
  await expect(window).toBeHidden();
  await expect
    .poll(async () => (await readingOf(page, book.id)).status)
    .toBe("reading");
});

test("a window opened again while a star is saved shows it", async ({
  page,
}) => {
  const book = await open(page);
  await finished(page).click();
  const window = moment(page);
  const answer = await hold(page, reviews, "PUT");
  await star(window, 4).check();
  await done(window).click();
  await press(page, "Rating, note, format and dates");
  answer(200);
  await expect(
    star(page.getByRole("dialog", { name: "Dune" }), 4),
  ).toBeChecked();
  expect((await readingOf(page, book.id)).rating).toBe(4);
});

test("a next book that cannot be started is said with its title", async ({
  page,
}) => {
  await setupAdmin(page);
  const next = await createBook(page, { title: "Dune Messiah", copy: {} });
  await setStatus(page.request, next.id, "want");
  const book = await reading(page);
  await page.goto(`/books/${book.id}`);
  await finished(page).click();
  await page.route(`**/api/v1/reading/books/${next.id}`, (route) =>
    route.request().method() === "PUT"
      ? route.fulfill({ status: 500 })
      : route.fallback(),
  );
  await moment(page)
    .getByRole("button", { name: /^Dune Messiah/ })
    .click();
  await moment(page)
    .getByRole("button", { name: "Done, and start Dune Messiah" })
    .click();
  await expect(toasts(page)).toContainText("“Dune Messiah” was not started.");
});

test("a typed day that cannot be stays with the reason", async ({ page }) => {
  const book = await open(page);
  await finished(page).click();
  const window = moment(page);
  const field = window.locator('input[type="date"]');
  await window.getByRole("button", { name: "Finished today" }).click();
  await page.getByRole("menuitem", { name: "Another day" }).click();
  await field.fill("2027-03-01");
  await field.press("Enter");
  await expect(window.getByRole("alert")).toHaveText(
    "A day cannot be in the future.",
  );
  await expect(field).toBeFocused();
  await field.fill("2026-10-01");
  await field.press("Enter");
  await expect(window.getByRole("alert")).toContainText(/start/i);

  // A press beside the window takes a day that can be.
  await field.fill("2026-12-01");
  await page.mouse.click(5, 5);
  await expect
    .poll(async () => (await readingOf(page, book.id)).endedOn)
    .toBe("2026-12-01");
});

test("a late Not finished yet closes only its own window", async ({ page }) => {
  await setupAdmin(page);
  const ids = new Map([
    ["Emma", (await reading(page, "Emma", 300)).id],
    ["Dune", (await reading(page)).id],
  ]);
  await page.goto("/today");
  await stage(page).getByRole("button", { name: "I finished it" }).click();
  const first = page.getByRole("dialog", { name: /^You finished/ });
  const title = (await first.getByRole("heading").first().innerText()).replace(
    "You finished ",
    "",
  );
  const other = title === "Dune" ? "Emma" : "Dune";
  const answer = Promise.withResolvers<void>();
  await page.route(
    new RegExp(`/reading/books/${ids.get(title)}(/reopen)?$`),
    async (route) => {
      if (route.request().method() === "GET") return route.fallback();
      await answer.promise;
      await route.continue();
    },
  );
  await first.getByRole("button", { name: "Not finished yet" }).click();
  await first.getByRole("button", { name: "Close" }).click();
  await expect(
    stage(page).getByRole("heading", { level: 1, name: other }),
  ).toBeVisible();
  // The stage swallows presses for a moment after the book on it changes.
  await page.waitForTimeout(actionTimes.done + 100);
  await stage(page).getByRole("button", { name: "I finished it" }).click();
  await expect(moment(page, other)).toBeVisible();
  answer.resolve();
  await expect
    .poll(async () => (await readingOf(page, ids.get(title) ?? "")).status)
    .toBe("reading");
  await page.waitForTimeout(500);
  await expect(moment(page, other)).toBeVisible();
});

test("the browser's Back closes the window, keeping what is typed", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await reading(page);
  await page.goto("/library");
  await page.getByRole("link", { name: /Dune/ }).first().click();
  await finished(page).click();
  await noteField(moment(page)).fill("Spice.");
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect
    .poll(async () => (await readingOf(page, book.id)).note)
    .toBe("Spice.");
});
