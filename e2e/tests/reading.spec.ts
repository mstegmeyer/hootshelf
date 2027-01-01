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
  dragEdge,
  finishBook,
  holdEdge,
  loggedPlaces,
  rateBook,
  setStatus,
  signIn,
  today,
  watchProgress,
} from "../reading.ts";
import { startSlowProxy } from "../slow-proxy.ts";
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
const clickFinished = (page: Page) =>
  yourReading(page)
    .getByRole("button", { name: "Finished", exact: true })
    .click();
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
  await expect(card).toContainText("Page 0");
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

const edge = (page: Page) => yourReading(page).getByRole("slider");
const numberButton = (page: Page) =>
  yourReading(page).getByRole("button", { name: /^I am on page/ });
const numberField = (page: Page) =>
  yourReading(page).getByRole("textbox", { name: "I am on page" });
const undoMove = (page: Page) =>
  yourReading(page).getByRole("button", { name: "Undo" });

/** Opens a book of 300 pages with page 60 reached, some days ago or today. */
async function openAtPage60(page: Page, reachedOn = "2026-01-10") {
  const book = await openBook(page, { pageCount: 300 });
  await setStatus(page.request, book.id, "reading", "2026-01-01");
  await addProgress(page.request, book.id, reachedOn, 60);
  await page.reload();
  await expect(yourReading(page)).toContainText("Page 60 of 300");
  return { book, card: yourReading(page), sent: watchProgress(page) };
}

test("the page is dragged, and Undo goes back", async ({ page }) => {
  const { book, card, sent } = await openAtPage60(page);
  await expect(edge(page)).toHaveAttribute("aria-valuetext", "Page 60 of 300");

  await holdEdge(edge(page), 0.1);
  await expect(card).toContainText("Page 90 of 300");
  await expect(card).toContainText("30%");
  expect(sent).toEqual([]);
  await page.mouse.up();

  await expect(undoMove(page)).toBeVisible();
  expect(await loggedPlaces(page.request, book.id)).toEqual([90, 60]);
  await undoMove(page).click();
  await expect(card).toContainText("Page 60 of 300");
  expect(await loggedPlaces(page.request, book.id)).toEqual([60]);
  expect(sent).toEqual(["POST 90", "DELETE"]);
});

test("a tap on the bar, a move up or down and a cancelled one change nothing", async ({
  page,
}) => {
  const { card, sent } = await openAtPage60(page);
  await edge(page).click({ position: { x: 5, y: 5 } });
  const { x, y } = await holdEdge(edge(page), 0);
  await page.mouse.move(x, y - 60);
  await page.mouse.up();
  await expect(card).toContainText("Page 60 of 300");

  await holdEdge(edge(page), 0.1);
  await expect(card).toContainText("Page 90 of 300");
  // What the browser says when it scrolls, or when a call comes in.
  await edge(page).dispatchEvent("pointercancel", { pointerId: 1 });
  await expect(card).toContainText("Page 60 of 300");
  await page.mouse.up();

  await holdEdge(edge(page), 0.1);
  await page.locator("body").dispatchEvent("pointerdown", { pointerId: 7 });
  await expect(card).toContainText("Page 60 of 300");
  await page.mouse.up();
  await page.waitForTimeout(1200);
  expect(sent).toEqual([]);
});

test("the arrow keys move the page and send it once", async ({ page }) => {
  const { card, sent } = await openAtPage60(page);
  await edge(page).focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight");
  await expect(edge(page)).toHaveAttribute("aria-valuetext", "Page 63 of 300");
  expect(sent).toEqual([]);
  await expect(undoMove(page)).toBeVisible();
  expect(sent).toEqual(["POST 63"]);
  await expect(edge(page)).toBeFocused();

  // Neither End nor Page Up finishes the book.
  await page.keyboard.press("End");
  await page.keyboard.press("PageUp");
  await expect(edge(page)).toHaveAttribute("aria-valuetext", "Page 299 of 300");
  await expect(undoMove(page)).toBeHidden();
  await expect(undoMove(page)).toBeVisible();
  await expect(statusButton(page, "Reading")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(card).toContainText("Page 299 of 300");
});

test("leaving the bar saves the page at once", async ({ page }) => {
  await openAtPage60(page);
  await edge(page).focus();
  await page.keyboard.press("PageDown");
  const saved = page.waitForRequest(/\/progress$/, { timeout: 700 });
  await numberButton(page).focus();
  expect((await saved).postDataJSON()).toMatchObject({ page: 50 });
});

test("leaving the page saves too, and a message offers the undo", async ({
  page,
}) => {
  const { book } = await openAtPage60(page);
  await edge(page).focus();
  await page.keyboard.press("ArrowRight");
  await page.getByRole("link", { name: "Reading", exact: true }).click();
  const reading = page.getByRole("region", { name: "Currently reading" });
  await expect(reading).toContainText("Page 61 of 300");
  await expect(toasts(page)).toContainText("Dune: Page 61 of 300");
  await toasts(page).getByRole("button", { name: "Undo" }).click();
  await expect(reading).toContainText("Page 60 of 300");
  expect(await loggedPlaces(page.request, book.id)).toEqual([60]);
});

test("closing the page saves the last keys", async ({ page }) => {
  const { book } = await openAtPage60(page);
  await edge(page).focus();
  await page.keyboard.press("ArrowRight");
  await page.goto("about:blank");
  await expect
    .poll(() => loggedPlaces(page.request, book.id))
    .toEqual([61, 60]);
});

test("a second drag replaces the first, and Undo goes back to that", async ({
  page,
}) => {
  const { book, card } = await openAtPage60(page);
  await dragEdge(edge(page), 0.1);
  await expect(undoMove(page)).toBeVisible();
  // Back a little, below the entry from today that is being replaced.
  await dragEdge(edge(page), -0.05);
  await expect(card).toContainText("Page 75 of 300");
  await expect(undoMove(page)).toBeHidden();
  await expect(undoMove(page)).toBeVisible();
  expect(await loggedPlaces(page.request, book.id)).toEqual([75, 60]);

  await undoMove(page).click();
  await expect(card).toContainText("Page 90 of 300");
  expect(await loggedPlaces(page.request, book.id)).toEqual([90, 60]);
});

test("dragging to the end does not finish the book", async ({ page }) => {
  const { card } = await openAtPage60(page);
  await dragEdge(edge(page), 1);
  await expect(undoMove(page)).toBeVisible();
  await expect(card).toContainText("Page 299 of 300");
  await expect(statusButton(page, "Reading")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("a page before an entry from today opens the dialog instead", async ({
  page,
}) => {
  const { book, card, sent } = await openAtPage60(page, today());
  await dragEdge(edge(page), -0.1);
  const dialog = page.getByRole("dialog", { name: "Update progress" });
  await expect(dialog.getByLabel("I am on page")).toHaveValue("30");
  await expect(dialog).toContainText("stays your progress");
  await expect(
    dialog
      .getByRole("group", { name: "Logged so far" })
      .getByText("Page 60 of 300"),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(card).toContainText("Page 60 of 300");
  await expect(edge(page)).toBeFocused();

  await numberButton(page).click();
  await numberField(page).fill("20");
  await page.keyboard.press("Enter");
  await expect(dialog.getByLabel("I am on page")).toHaveValue("20");
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(numberButton(page)).toBeFocused();
  expect(sent).toEqual([]);
  expect(await loggedPlaces(page.request, book.id)).toEqual([60]);
});

test("the page is typed where it stands", async ({ page }) => {
  const { card, sent } = await openAtPage60(page);
  const around = [
    edge(page),
    card.getByText("of 300"),
    card.getByText("20%"),
    card.getByRole("button", { name: "Update progress" }),
  ];
  const boxes = () => Promise.all(around.map((one) => one.boundingBox()));
  const fontSize = (one: Locator) =>
    one.evaluate((element) => getComputedStyle(element).fontSize);
  const before = await boxes();
  const size = await fontSize(numberButton(page));
  const line = async (one: Locator) => {
    const box = await one.boundingBox();
    return box && { y: box.y, height: box.height };
  };
  const numberLine = await line(numberButton(page));

  await numberButton(page).click();
  const field = numberField(page);
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("60");
  await expect(field).toHaveAttribute("inputmode", "numeric");
  expect(await boxes()).toEqual(before);
  expect(await fontSize(field)).toBe(size);
  expect(await line(field)).toEqual(numberLine);

  // The page reached is selected, so that typing replaces it.
  await page.keyboard.type("90");
  await page.keyboard.press("Escape");
  await expect(numberButton(page)).toBeFocused();
  await expect(card).toContainText("Page 60 of 300");

  await page.keyboard.press("Enter");
  await field.fill("");
  await page.keyboard.press("Enter");
  await expect(numberButton(page)).toBeFocused();
  await expect(card).toContainText("Page 60 of 300");
  expect(sent).toEqual([]);

  await numberButton(page).click();
  await page.keyboard.type("120");
  await page.keyboard.press("Enter");
  await expect(numberButton(page)).toBeFocused();
  await expect(card).toContainText("Page 120 of 300");
  await expect(undoMove(page)).toBeVisible();

  await numberButton(page).click();
  await page.keyboard.type("130");
  await edge(page).focus();
  await expect(field).toBeHidden();
  await expect(card).toContainText("Page 130 of 300");
  await expect(edge(page)).toBeFocused();
  expect(sent).toEqual(["POST 120", "POST 130", "DELETE"]);
});

test("the dialog opens with the page just typed", async ({ page }) => {
  const { card } = await openAtPage60(page);
  // Still being saved when the dialog opens.
  await page.route("**/progress", () => {});
  await numberButton(page).click();
  await page.keyboard.type("120");
  await card.getByRole("button", { name: "Update progress" }).click();
  const dialog = page.getByRole("dialog", { name: "Update progress" });
  await expect(dialog.getByLabel("I am on page")).toHaveValue("120");
});

test("a page beyond the last one is not saved and says why", async ({
  page,
}) => {
  const { card, sent } = await openAtPage60(page);
  await numberButton(page).click();
  const field = numberField(page);
  await page.keyboard.type("412");
  await page.keyboard.press("Enter");
  await expect(card.getByRole("alert")).toContainText(
    "This book has 300 pages.",
  );
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("412");
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toHaveAccessibleDescription(/This book has 300 pages/);

  await field.fill("41");
  await expect(card.getByRole("alert")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(card).toContainText("Page 60 of 300");
  expect(sent).toEqual([]);
});

test("the last page typed finishes the book", async ({ page }) => {
  const { card } = await openAtPage60(page);
  await numberButton(page).click();
  await page.keyboard.type("300");
  await page.keyboard.press("Enter");
  await expect(toasts(page)).toContainText("Marked “Dune” as read");
  await expect(statusButton(page, "Read")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await toasts(page).getByRole("button", { name: "Undo" }).click();
  await expect(card).toContainText("Page 60 of 300");
});

test("a page that could not be saved stays to be tried again", async ({
  page,
}) => {
  const { book, card } = await openAtPage60(page);
  const progress = "**/api/v1/reading/books/*/progress";
  await page.route(progress, (route) => route.abort());
  await dragEdge(edge(page), 0.1);
  const again = card.getByRole("button", { name: "Try again" });
  await expect(again).toBeVisible();
  await expect(card.getByRole("alert")).toBeVisible();
  await expect(card).toContainText("Page 90 of 300");
  // Back where it was, there is nothing left to save.
  await dragEdge(edge(page), -0.1);
  await expect(again).toBeHidden();
  await expect(card.getByRole("alert")).toHaveCount(0);

  await numberButton(page).click();
  await page.keyboard.type("120");
  await page.keyboard.press("Enter");
  await expect(card.getByRole("alert")).toBeVisible();
  await expect(numberField(page)).toHaveValue("120");
  await expect(numberField(page)).toBeFocused();

  await page.unroute(progress);
  await again.click();
  await expect(numberField(page)).toBeHidden();
  await expect(card).toContainText("Page 120 of 300");
  await expect(card.getByRole("alert")).toHaveCount(0);
  expect(await loggedPlaces(page.request, book.id)).toEqual([120, 60]);
});

test("Undo takes a page that another tab has removed as gone", async ({
  page,
  context,
}) => {
  const { book, card } = await openAtPage60(page);
  await dragEdge(edge(page), 0.1);
  await expect(undoMove(page)).toBeVisible();
  const other = await context.newPage();
  await other.goto(`/books/${book.id}`);
  await yourReading(other)
    .getByRole("button", { name: "Update progress" })
    .click();
  const dialog = other.getByRole("dialog", { name: "Update progress" });
  await dialog.getByText("Logged so far").click();
  await dialog.getByRole("button", { name: /^Remove Page 90/ }).click();
  await expect(dialog).toContainText("1 entry");
  await addProgress(page.request, book.id, today(), 150);

  await undoMove(page).click();
  await expect(card).toContainText("Page 150 of 300");
  await expect(card.getByRole("alert")).toHaveCount(0);
  expect(await loggedPlaces(page.request, book.id)).toEqual([150, 60]);
});

test("focus stays on the page when the undo is over", async ({ page }) => {
  await openAtPage60(page);
  await edge(page).focus();
  await page.keyboard.press("ArrowRight");
  await expect(undoMove(page)).toBeVisible();
  await undoMove(page).press("Enter");
  await expect(yourReading(page).getByRole("status").first()).toHaveText(
    "Undone",
  );
  await expect(edge(page)).toBeFocused();
});

test("without a page count the page is only typed", async ({ page }) => {
  const book = await openBook(page);
  await setStatus(page.request, book.id, "reading");
  await page.reload();
  const card = yourReading(page);
  await expect(card).toContainText("Page 0");
  await expect(edge(page)).toHaveCount(0);
  await numberButton(page).click();
  await page.keyboard.type("45");
  await page.keyboard.press("Enter");
  await expect(card).toContainText("Page 45");
  await expect.poll(() => loggedPlaces(page.request, book.id)).toEqual([45]);
});

test("the knob and the number are large enough to hit", async ({
  page,
  isMobile,
}) => {
  const book = await openBook(page, { pageCount: 300 });
  await setStatus(page.request, book.id, "reading");
  await page.reload();
  /** How far a control can be hit from a point in it, the lesser way. */
  const reach = (control: Locator, x: number) =>
    control.evaluate((element, x) => {
      const box = element.getBoundingClientRect();
      const left = box.x + x * box.width;
      const top = box.y + box.height / 2;
      const isHit = (dx: number, dy: number) =>
        element.contains(document.elementFromPoint(left + dx, top + dy));
      const count = (dx: number, dy: number) => {
        let steps = 0;
        while (steps < 100 && isHit(steps * dx, steps * dy)) steps += 1;
        return steps;
      };
      return Math.min(
        count(-1, 0) + count(1, 0) - 1,
        count(0, -1) + count(0, 1) - 1,
      );
    }, x);
  // One pixel less, for places between two of them.
  const enough = (isMobile ? 44 : 24) - 1;
  await edge(page).scrollIntoViewIfNeeded();
  // At page 0 the knob stands at the very start of the bar.
  expect(await reach(edge(page), 0)).toBeGreaterThanOrEqual(enough);
  expect(await reach(numberButton(page), 0.5)).toBeGreaterThanOrEqual(enough);
});

test("the number grows with the text and stays inside its button", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(":root { font-size: 200% }");
    document.adoptedStyleSheets.push(sheet);
  });
  await openAtPage60(page);
  const room = await numberButton(page).evaluate((button) => {
    const box = button.getBoundingClientRect();
    const words = document.createRange();
    words.selectNodeContents(button);
    const text = words.getBoundingClientRect();
    return Math.min(text.top - box.top, box.bottom - text.bottom);
  });
  expect(room).toBeGreaterThanOrEqual(-1);
});

test("with reduced motion the bar follows but does not grow", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openAtPage60(page);
  const track = edge(page).locator("> span").first();
  const height = (await track.boundingBox())?.height;
  await holdEdge(edge(page), 0.1);
  await expect(edge(page)).toHaveAttribute("aria-valuenow", "90");
  await page.waitForTimeout(400);
  expect((await track.boundingBox())?.height).toBe(height);
  await page.mouse.up();
});

for (const { button, message } of [
  { button: "Finished", message: "Marked “Dune” as read" },
  { button: "Abandoned", message: "Gave up “Dune”" },
]) {
  test(`${button} right after a drag keeps its own message`, async ({
    page,
  }) => {
    const { card } = await openAtPage60(page);
    await dragEdge(edge(page), 1);
    await expect(undoMove(page)).toBeVisible();
    await card.getByRole("button", { name: button, exact: true }).click();
    await expect(toasts(page)).toContainText(message);
    await expect(edge(page)).toHaveCount(0);
    await expect(toasts(page)).toContainText(message);
    await expect(toasts(page)).not.toContainText("Page 299");
    await toasts(page).getByRole("button", { name: "Undo" }).click();
    await expect(card).toContainText("Page 299 of 300");
  });
}

test("a typed page that failed and is tried again can be undone", async ({
  page,
}) => {
  const { book, card } = await openAtPage60(page);
  const progress = "**/api/v1/reading/books/*/progress";
  await page.route(progress, (route) => route.abort());
  await numberButton(page).click();
  await page.keyboard.type("120");
  await page.keyboard.press("Enter");
  const again = card.getByRole("button", { name: "Try again" });
  await expect(again).toBeVisible();
  await page.unroute(progress);
  await again.click();
  await expect(numberField(page)).toBeHidden();

  await undoMove(page).click();
  await expect(card).toContainText("Page 60 of 300");
  expect(await loggedPlaces(page.request, book.id)).toEqual([60]);
});

test("Enter tries a typed page that failed again", async ({ page }) => {
  const { book, sent } = await openAtPage60(page);
  const progress = "**/api/v1/reading/books/*/progress";
  await page.route(progress, (route) => route.abort());
  await numberButton(page).click();
  await page.keyboard.type("120");
  await page.keyboard.press("Enter");
  await expect(yourReading(page).getByRole("alert")).toBeVisible();
  await page.unroute(progress);
  await page.keyboard.press("Enter");
  await expect(numberField(page)).toBeHidden();
  expect(await loggedPlaces(page.request, book.id)).toEqual([120, 60]);
  expect(sent).toEqual(["POST 120", "POST 120"]);
});

test("a page set just before another book opens stays with its book", async ({
  page,
}) => {
  await setupAdmin(page);
  const [emma, dune] = [
    await createBook(page, { title: "Emma", pageCount: 300, copy: {} }),
    await createBook(page, { title: "Dune", pageCount: 300, copy: {} }),
  ];
  for (const [book, reached] of [
    [emma, 20],
    [dune, 60],
  ] as const) {
    await setStatus(page.request, book.id, "reading", "2026-01-01");
    await addProgress(page.request, book.id, "2026-01-10", reached);
  }
  await page.goto("/reading");
  const current = page.getByRole("region", { name: "Currently reading" });
  await current.getByRole("link", { name: "Emma" }).first().click();
  await expect(yourReading(page)).toContainText("Page 20 of 300");
  await page.getByRole("link", { name: "Reading", exact: true }).click();
  await current.getByRole("link", { name: "Dune" }).first().click();
  await expect(yourReading(page)).toContainText("Page 60 of 300");

  await edge(page).focus();
  await page.keyboard.press("ArrowRight");
  await page.evaluate(() => history.go(-2));
  await expect(page.getByRole("heading", { name: "Emma" })).toBeVisible();
  await expect(toasts(page)).toContainText("Dune: Page 61 of 300");
  await expect(yourReading(page)).toContainText("Page 20 of 300");
  await page.waitForTimeout(1200);
  expect(await loggedPlaces(page.request, emma.id)).toEqual([20]);
  expect(await loggedPlaces(page.request, dune.id)).toEqual([61, 60]);
});

for (const from of ["book", "reading"] as const) {
  test(`a page typed before leaving the ${from} page is checked all the same`, async ({
    page,
  }) => {
    const { book, sent } = await openAtPage60(page, today());
    if (from === "reading") await page.goto("/reading");
    const number = page.getByRole("button", { name: /^I am on page/ });
    const library = page.getByRole("link", { name: "Library", exact: true });
    // The entries come only once the page is being left.
    let isTyped = false;
    await page.route(`**/api/v1/reading/books/${book.id}`, async (route) => {
      if (isTyped) await expect(page).toHaveURL("/library");
      await route.continue();
    });

    await number.click();
    isTyped = true;
    await page.keyboard.type("30");
    await library.first().click();
    await expect(toasts(page)).toContainText(
      "Not saved for “Dune”: Page 30 of 300.",
    );
    expect(sent).toEqual([]);
    isTyped = false;
    await toasts(page).getByRole("button", { name: "Open book" }).click();
    await expect(yourReading(page)).toContainText("Page 60 of 300");

    await numberButton(page).click();
    isTyped = true;
    await page.keyboard.type("90");
    await library.first().click();
    await expect(toasts(page)).toContainText("Dune: Page 90 of 300");
    expect(await loggedPlaces(page.request, book.id)).toEqual([90, 60]);
  });
}

test("closing the tab during a save sends the page set after it", async ({
  page,
}) => {
  const { book, sent } = await openAtPage60(page);
  await page.route("**/progress", () => {}, { times: 1 });
  await dragEdge(edge(page), 0.1);
  await expect.poll(() => sent).toEqual(["POST 90"]);
  await edge(page).focus();
  await page.keyboard.press("ArrowRight");
  await page.goto("about:blank");
  await expect
    .poll(() => loggedPlaces(page.request, book.id))
    .toEqual([91, 60]);
});

test("a page that would not count is not sent when the tab closes", async ({
  page,
}) => {
  const { book, sent } = await openAtPage60(page, today());
  await page.route(`**/api/v1/reading/books/${book.id}`, () => {});
  await edge(page).focus();
  await page.keyboard.press("ArrowLeft");
  await page.goto("about:blank");
  await page.waitForTimeout(500);
  expect(sent).toEqual([]);
  expect(await loggedPlaces(page.request, book.id)).toEqual([60]);
});

test("a refused page is told once when the next page takes its time", async ({
  page,
}) => {
  await openAtPage60(page, today());
  await page.evaluate(() => {
    const seen = new Set<Element>();
    new MutationObserver(() => {
      for (const toast of document.querySelectorAll("li[data-state=open]")) {
        seen.add(toast);
      }
      document.body.dataset.toasts = String(seen.size);
    }).observe(document.body, { childList: true, subtree: true });
  });
  const loaded = Promise.withResolvers<void>();
  await page.route("**/assets/*.js", async (route) => {
    await loaded.promise;
    await route.continue();
  });
  await numberButton(page).click();
  await page.keyboard.type("30");
  await page.getByRole("link", { name: "Loans", exact: true }).first().click();
  await expect(toasts(page)).toContainText("Not saved for “Dune”");
  // The old page is still there, and is not left with a page nobody saves.
  await expect(numberButton(page)).toHaveText("60");
  await expect(numberField(page)).toHaveCount(0);

  loaded.resolve();
  await expect(yourReading(page)).toHaveCount(0);
  await page.waitForTimeout(500);
  await expect(page.locator("body")).toHaveAttribute("data-toasts", "1");
});

test("without the entries a page is sent instead of refused unchecked", async ({
  page,
}) => {
  const { book, sent } = await openAtPage60(page);
  await page.goto("/reading");
  const number = page.getByRole("button", { name: /^I am on page/ });
  const loggedPlace = `**/api/v1/reading/books/${book.id}`;
  await page.route(loggedPlace, (route) => route.fulfill({ status: 500 }));
  await number.click();
  await page.keyboard.type("50");
  await page.keyboard.press("Enter");
  await expect.poll(() => sent).toEqual(["POST 50"]);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(number).toHaveText("50");

  await number.click();
  await page.keyboard.type("40");
  await page
    .getByRole("link", { name: "Library", exact: true })
    .first()
    .click();
  await expect(toasts(page)).toContainText("Dune: Page 40 of 300");
  expect(await loggedPlaces(page.request, book.id)).toEqual([40, 60]);
});

test("without the entries a page is sent when the tab closes", async ({
  page,
}) => {
  const { book } = await openAtPage60(page);
  await page.goto("/reading");
  await page.route(`**/api/v1/reading/books/${book.id}`, () => {});
  await page.getByRole("slider", { name: "Page: Dune" }).focus();
  await page.keyboard.press("ArrowLeft");
  await page.goto("about:blank");
  await expect
    .poll(() => loggedPlaces(page.request, book.id))
    .toEqual([59, 60]);
});

test("a typed page is not taken for a time that came in between", async ({
  page,
}) => {
  const book = await openBook(page, { pageCount: 300, duration: hours(10) });
  await setStatus(page.request, book.id, "reading", "2026-01-01");
  await addProgress(page.request, book.id, "2026-01-10", 60);
  await page.reload();
  const sent = watchProgress(page);
  await numberButton(page).click();
  await page.keyboard.type("30");
  // Listened on the phone in the meantime.
  await addTimeProgress(page.request, book.id, "2026-01-20", hours(3));
  await page.evaluate(() =>
    window.dispatchEvent(new Event("visibilitychange")),
  );
  await expect(yourReading(page)).toContainText("3:00:00 of 10:00:00");
  await page
    .getByRole("link", { name: "Library", exact: true })
    .first()
    .click();
  await expect(yourReading(page)).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(sent).toEqual([]);
});

test("a page typed but not confirmed is saved on the way back", async ({
  page,
}) => {
  const { book } = await openAtPage60(page);
  await page.goto("/reading");
  await page.getByRole("link", { name: "Dune" }).first().click();
  await numberButton(page).click();
  await page.keyboard.type("90");
  await page.goBack();
  await expect(toasts(page)).toContainText("Dune: Page 90 of 300");
  await expect(
    page.getByRole("region", { name: "Currently reading" }),
  ).toContainText("Page 90 of 300");
  expect(await loggedPlaces(page.request, book.id)).toEqual([90, 60]);
});

test("giving up a page whose answer got lost takes it back", async ({
  page,
}) => {
  const { book, card } = await openAtPage60(page);
  await page.route("**/api/v1/reading/books/*/progress", async (route) => {
    await route.fetch();
    await route.abort();
  });
  await numberButton(page).click();
  await page.keyboard.type("120");
  await page.keyboard.press("Enter");
  await expect(card.getByRole("button", { name: "Try again" })).toBeVisible();
  expect(await loggedPlaces(page.request, book.id)).toEqual([120, 60]);
  await page.keyboard.press("Escape");
  await expect.poll(() => loggedPlaces(page.request, book.id)).toEqual([60]);
  await expect(card).toContainText("Page 60 of 300");
});

test("giving up a page that could not replace the one before keeps that", async ({
  page,
}) => {
  const { book, card } = await openAtPage60(page);
  await dragEdge(edge(page), 0.1);
  await expect(undoMove(page)).toBeVisible();
  const entries = "**/api/v1/reading/books/*/progress/*";
  await page.route(entries, (route) => route.abort());
  await numberButton(page).click();
  await page.keyboard.type("120");
  await page.keyboard.press("Enter");
  await expect(card.getByRole("button", { name: "Try again" })).toBeVisible();
  await page.unroute(entries);
  await page.keyboard.press("Escape");
  await expect(card).toContainText("Page 90 of 300");
  await expect
    .poll(() => loggedPlaces(page.request, book.id))
    .toEqual([90, 60]);
  await expect(card).toContainText("Page 90 of 300");
});

test("the ring turns while the entries are still on their way", async ({
  page,
}) => {
  const { book } = await openAtPage60(page);
  const held = Promise.withResolvers<void>();
  await page.route(`**/api/v1/reading/books/${book.id}`, async (route) => {
    await held.promise;
    await route.continue();
  });
  await dragEdge(edge(page), 0.1);
  const saving = yourReading(page).locator("button[aria-busy=true]");
  await expect(saving).toBeVisible({ timeout: 1000 });
  held.resolve();
  await expect(undoMove(page)).toBeVisible();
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

test("the note opens the entries that were folded just before", async ({
  page,
}) => {
  await openAtPage60(page, today());
  await yourReading(page)
    .getByRole("button", { name: "Update progress" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Update progress" });
  await dialog.getByText("Logged so far").click();
  await expect(dialog.getByRole("listitem")).toBeVisible();

  // The browser tells of the folding later, when the note is there already.
  await dialog
    .getByLabel("I am on page")
    .evaluate(async (field: HTMLInputElement) => {
      field.form?.querySelector("summary")?.click();
      const { set } =
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value") ??
        {};
      set?.call(field, "30");
      field.dispatchEvent(new Event("input", { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 200));
    });
  await expect(dialog).toContainText("stays your progress");
  await expect(dialog.getByRole("listitem")).toBeVisible();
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

for (const from of ["the dialog", "the card", "the bar"]) {
  test(`finishing from ${from} outlives a removed entry at the end`, async ({
    page,
  }) => {
    await page.clock.install();
    const book = await openBook(page, { duration: hours(10), pageCount: 300 });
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
      if (from === "the card") {
        await clickFinished(page);
      } else {
        await numberButton(page).click();
        await page.keyboard.type("300");
        await page.keyboard.press("Enter");
      }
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

/** Presses a button among the entries of the dialog, which closes again. */
async function pressInEntries(page: Page, name: RegExp) {
  await yourReading(page)
    .getByRole("button", { name: "Update progress" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Update progress" });
  await dialog.getByText("Logged so far").click();
  await dialog.getByRole("button", { name }).click();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
}

test("a move counts beside a removed entry, which can still be undone", async ({
  page,
}) => {
  const { book, card } = await openAtPage60(page);
  await addProgress(page.request, book.id, today(), 240);
  await page.reload();
  await expect(card).toContainText("Page 240 of 300");
  await pressInEntries(page, /^Remove Page 240/);
  await expect(card).toContainText("Page 60 of 300");

  await dragEdge(edge(page), 0.1);
  await expect(undoMove(page)).toBeVisible();
  await expect(card).toContainText("Page 90 of 300");
  await undoMove(page).click();
  await expect(card).toContainText("Page 60 of 300");
  await pressInEntries(page, /^Undo: Page 240/);
  await expect(card).toContainText("Page 240 of 300");
  expect(await loggedPlaces(page.request, book.id)).toEqual([240, 60]);
});

test("a move can be undone beside an entry removed since", async ({ page }) => {
  const { book, card } = await openAtPage60(page);
  await dragEdge(edge(page), 0.1);
  await expect(undoMove(page)).toBeVisible();
  await pressInEntries(page, /^Remove Page 60/);
  await expect(card).toContainText("Page 90 of 300");

  await undoMove(page).click();
  await expect(card).toContainText("Page 0 of 300");
  await pressInEntries(page, /^Undo: Page 60/);
  await expect(card).toContainText("Page 60 of 300");
  expect(await loggedPlaces(page.request, book.id)).toEqual([60]);
});

test("a move that is removed has only the undo of its removal", async ({
  page,
}) => {
  const { book, card } = await openAtPage60(page);
  await dragEdge(edge(page), 0.1);
  await expect(undoMove(page)).toBeVisible();
  await pressInEntries(page, /^Remove Page 90/);
  await expect(card).toContainText("Page 60 of 300");
  await expect(undoMove(page)).toBeHidden({ timeout: 1000 });

  // The next move does not take over an entry that is on its way out.
  await dragEdge(edge(page), 0.2);
  await expect(undoMove(page)).toBeVisible();
  await expect(card).toContainText("Page 120 of 300");
  await pressInEntries(page, /^Undo: Page 90/);
  await undoMove(page).click();
  await expect(card).toContainText("Page 90 of 300");
  expect(await loggedPlaces(page.request, book.id)).toEqual([90, 60]);
});

/** What the page sends to change a status, as opposed to its progress. */
function changesOf(page: Page) {
  const changes: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET" && !/\/progress(\/|$)/.test(pathname)) {
      changes.push(request.method());
    }
  });
  return changes;
}

const progressOf = "**/api/v1/reading/books/*/progress";
const statusChanges = [
  {
    name: "finishing",
    change: clickFinished,
    after: ["read"],
    places: [300, 90, 60],
  },
  {
    name: "giving up",
    change: (page: Page) => statusButton(page, "Abandoned").click(),
    after: ["abandoned"],
    places: [90, 60],
  },
  {
    name: "putting the book back",
    change: (page: Page) => statusButton(page, "Want to read").click(),
    after: ["want"],
    places: [90, 60],
  },
];

for (const { name, change, after, places } of [
  ...statusChanges,
  {
    name: "clearing",
    change: async (page: Page) => {
      await clearStatus(page);
      await sendDeletions(page);
    },
    after: [undefined],
    places: null,
  },
  {
    name: "correcting a cleared status",
    change: async (page: Page) => {
      await clearStatus(page);
      await statusButton(page, "Abandoned").click();
    },
    after: ["abandoned"],
    places: [90, 60],
  },
]) {
  test(`${name} waits for a page still being saved`, async ({ page }) => {
    await page.clock.install();
    const { book } = await openAtPage60(page);
    const saved = Promise.withResolvers<void>();
    await page.route(progressOf, async (route) => {
      await saved.promise;
      await route.continue();
    });
    const changes = changesOf(page);

    await dragEdge(edge(page), 0.1);
    await change(page);
    await page.waitForTimeout(300);
    expect(changes).toEqual([]);
    saved.resolve();
    await expect.poll(() => readThroughs(page, book.id)).toEqual(after);
    expect(changes).toHaveLength(1);
    if (places) {
      expect(await loggedPlaces(page.request, book.id)).toEqual(places);
    }
  });
}

for (const { name, change, after, places } of statusChanges) {
  test(`${name} does not go past a page that could not be saved`, async ({
    page,
  }) => {
    const { book, card } = await openAtPage60(page);
    const refused = Promise.withResolvers<void>();
    await page.route(
      progressOf,
      async (route) => {
        await refused.promise;
        await route.abort();
      },
      { times: 1 },
    );
    const changes = changesOf(page);

    await dragEdge(edge(page), 0.1);
    await change(page);
    refused.resolve();
    await expect(card.getByRole("button", { name: "Try again" })).toBeVisible();
    await page.waitForTimeout(300);
    expect(changes).toEqual([]);
    await expect(card).toContainText("Page 90 of 300");
    await expect(card.getByRole("alert")).toHaveCount(1);
    await expect(toasts(page).getByRole("listitem")).toHaveCount(0);

    // The next press tries the page again as well.
    await change(page);
    await expect.poll(() => readThroughs(page, book.id)).toEqual(after);
    expect(await loggedPlaces(page.request, book.id)).toEqual(places);
  });
}

for (const { name, change, after, places } of [
  ...statusChanges,
  {
    name: "finishing in the dialog",
    change: async (page: Page) => {
      await yourReading(page)
        .getByRole("button", { name: "Update progress" })
        .click();
      await page
        .getByRole("dialog", { name: "Update progress" })
        .getByRole("button", { name: "I finished the book" })
        .click();
    },
    after: ["read"],
    places: [300, 90, 60],
  },
]) {
  test(`closing the tab while ${name} waits for a page sends both`, async ({
    page,
    context,
    baseURL,
  }) => {
    const { book } = await openAtPage60(page);
    const proxy = await startSlowProxy(
      baseURL as string,
      (request) => /^POST .*\/progress$/.test(request),
      1500,
    );
    const tab = await context.newPage();
    await tab.goto(`${proxy.url}/books/${book.id}`);
    await dragEdge(edge(tab), 0.1);
    await change(tab);
    await tab.waitForTimeout(300);
    await tab.goto("about:blank");
    await expect.poll(() => readThroughs(page, book.id)).toEqual(after);
    // It comes last, and is still one of the same read-through.
    await expect
      .poll(() => loggedPlaces(page.request, book.id))
      .toEqual(places);
    expect(await readThroughs(page, book.id)).toEqual(after);
    proxy.close();
  });
}

test("closing the tab while finishing waits for a removed entry sends both", async ({
  page,
  context,
  baseURL,
}) => {
  const { book } = await openAtPage60(page);
  await addProgress(page.request, book.id, today(), 240);
  const proxy = await startSlowProxy(
    baseURL as string,
    (request) => request.startsWith("DELETE "),
    1500,
  );
  const tab = await context.newPage();
  await tab.goto(`${proxy.url}/books/${book.id}`);
  await pressInEntries(tab, /^Remove Page 240/);
  await clickFinished(tab);
  await tab.waitForTimeout(300);
  await tab.goto("about:blank");
  await expect.poll(() => readThroughs(page, book.id)).toEqual(["read"]);
  await expect
    .poll(() => loggedPlaces(page.request, book.id))
    .toEqual([300, 60]);
  proxy.close();
});

test("a page moved in an old tab stays with what it was moved in", async ({
  page,
}) => {
  const { book, card } = await openAtPage60(page);
  await finishBook(page.request, book.id, today());
  await setStatus(page.request, book.id, "reading");
  await addProgress(page.request, book.id, today(), 200);

  await dragEdge(edge(page), 0.1);
  await expect(card).toContainText("Page 200 of 300");
  expect(await loggedPlaces(page.request, book.id)).toEqual([200]);
  await expect(toasts(page)).toContainText("Dune: Page 90 of 300");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a page moved in an old tab does not finish the book once more", async ({
  page,
}) => {
  const { book } = await openAtPage60(page);
  await finishBook(page.request, book.id, today());
  await watchFor(page, "Marked “Dune” as read");
  await dragEdge(edge(page), 0.1);
  await expect(statusButton(page, "Read")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(await loggedPlaces(page.request, book.id)).toEqual([300, 90, 60]);
  await page.waitForTimeout(300);
  await expect(toasts(page).getByRole("listitem")).toHaveCount(0);
});

test("a status does not go past the undo of a page that failed", async ({
  page,
}) => {
  const { book, card } = await openAtPage60(page);
  await dragEdge(edge(page), 0.1);
  await expect(undoMove(page)).toBeVisible();
  const refused = Promise.withResolvers<void>();
  await page.route(
    `${progressOf}/*`,
    async (route) => {
      await refused.promise;
      await route.fulfill({ status: 503, body: "" });
    },
    { times: 1 },
  );
  const changes = changesOf(page);

  await undoMove(page).click();
  await statusButton(page, "Abandoned").click();
  refused.resolve();
  await expect(card.getByRole("button", { name: "Try again" })).toBeVisible();
  await page.waitForTimeout(300);
  expect(changes).toEqual([]);
  await expect(card.getByRole("alert")).toHaveCount(1);

  await statusButton(page, "Abandoned").click();
  await expect.poll(() => readThroughs(page, book.id)).toEqual(["abandoned"]);
  expect(await loggedPlaces(page.request, book.id)).toEqual([60]);
});

test("a page that fails offline is not lost to the status pressed next", async ({
  page,
  context,
}) => {
  const { book, card } = await openAtPage60(page);
  await context.setOffline(true);
  await dragEdge(edge(page), 0.1);
  await expect(card.getByRole("button", { name: "Try again" })).toBeVisible();
  await statusButton(page, "Abandoned").click();
  await context.setOffline(false);
  await expect.poll(() => readThroughs(page, book.id)).toEqual(["abandoned"]);
  expect(await loggedPlaces(page.request, book.id)).toEqual([90, 60]);
});

test("finishing on the Reading page does not go past a page that failed", async ({
  page,
}) => {
  const { book } = await openAtPage60(page);
  await page.goto("/reading");
  const refused = Promise.withResolvers<void>();
  await page.route(progressOf, async (route) => {
    await refused.promise;
    await route.abort();
  });
  const changes = changesOf(page);
  await dragEdge(page.getByRole("slider", { name: "Page: Dune" }), 0.1);
  await page
    .getByRole("listitem")
    .getByRole("button", { name: "Finished", exact: true })
    .click();
  refused.resolve();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await page.waitForTimeout(300);
  expect(changes).toEqual([]);
  await expect(page.getByRole("alert")).toHaveCount(1);
  await expect(toasts(page).getByRole("listitem")).toHaveCount(0);
  expect(await readThroughs(page, book.id)).toEqual(["reading"]);
});

test("finishing in the dialog does not go past a page that failed", async ({
  page,
}) => {
  const { book, card } = await openAtPage60(page);
  const refused = Promise.withResolvers<void>();
  await page.route(progressOf, async (route) => {
    await refused.promise;
    await route.abort();
  });
  const changes = changesOf(page);
  await dragEdge(edge(page), 0.1);
  await card.getByRole("button", { name: "Update progress" }).click();
  const dialog = page.getByRole("dialog", { name: "Update progress" });
  await dialog.getByRole("button", { name: "I finished the book" }).click();
  refused.resolve();
  await expect(dialog.getByRole("alert")).toContainText(
    "The server cannot be reached.",
  );
  expect(changes).toEqual([]);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(card).toContainText("Page 90 of 300");
  await expect(card.getByRole("button", { name: "Try again" })).toBeVisible();
  expect(await readThroughs(page, book.id)).toEqual(["reading"]);
});

test("a cleared status is not corrected past a page that failed", async ({
  page,
}) => {
  const { book, card } = await openAtPage60(page);
  const refused = Promise.withResolvers<void>();
  await page.route(progressOf, async (route) => {
    await refused.promise;
    await route.abort();
  });
  const changes = changesOf(page);
  await dragEdge(edge(page), 0.1);
  await clearStatus(page);
  await statusButton(page, "Abandoned").click();
  refused.resolve();
  await expect(toasts(page)).toContainText("The server cannot be reached.");
  await page.waitForTimeout(300);
  expect(changes).toEqual([]);
  await expect(card.getByRole("alert")).toHaveCount(0);
  await expect(card).toContainText("Page 60 of 300");
  expect(await readThroughs(page, book.id)).toEqual(["reading"]);
});

test("a page that failed does not keep a cleared status", async ({ page }) => {
  await page.clock.install();
  const { book } = await openAtPage60(page);
  const refused = Promise.withResolvers<void>();
  await page.route(progressOf, async (route) => {
    await refused.promise;
    await route.abort();
  });
  await dragEdge(edge(page), 0.1);
  await clearStatus(page);
  await sendDeletions(page);
  refused.resolve();
  await expect.poll(() => readThroughs(page, book.id)).toEqual([undefined]);
});

test("a status does not go past a page that would not count", async ({
  page,
}) => {
  const { book, sent } = await openAtPage60(page, today());
  const checked = Promise.withResolvers<void>();
  await page.route(`**/api/v1/reading/books/${book.id}`, async (route) => {
    if (route.request().method() === "GET") await checked.promise;
    await route.continue();
  });
  const changes = changesOf(page);
  await dragEdge(edge(page), -0.1);
  await statusButton(page, "Abandoned").click();
  await page.waitForTimeout(300);
  checked.resolve();

  // As without the status, and nothing takes it away again.
  const dialog = page.getByRole("dialog", { name: "Update progress" });
  await expect(dialog.getByLabel("I am on page")).toHaveValue("30");
  await page.waitForTimeout(500);
  await expect(dialog).toBeVisible();
  expect(changes).toEqual([]);
  expect(sent).toEqual([]);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(yourReading(page).getByRole("alert")).toHaveCount(0);

  await statusButton(page, "Abandoned").click();
  await expect.poll(() => readThroughs(page, book.id)).toEqual(["abandoned"]);
  expect(await loggedPlaces(page.request, book.id)).toEqual([60]);
});

for (const { name, press, savingMs } of [
  {
    // As long as a finger or a mouse button is down: the server is faster.
    name: "clicked at once",
    savingMs: 100,
    press: (button: Locator) => button.click({ delay: 300 }),
  },
  {
    name: "pressed while that is being saved",
    // Long enough for a busy computer to press in that time.
    savingMs: 1500,
    press: async (button: Locator) => {
      await button.page().keyboard.press("Enter");
      await button.click();
    },
  },
]) {
  for (const [label, status] of [
    ["Abandoned", "abandoned"],
    ["Want to read", "want"],
  ] as const) {
    test(`“${label}” ${name} wins over the last page typed`, async ({
      page,
    }) => {
      const { book, card } = await openAtPage60(page);
      await page.route(progressOf, async (route) => {
        await new Promise((resolve) => setTimeout(resolve, savingMs));
        await route.continue();
      });
      const seen = await watchFor(page, "as read");
      await numberButton(page).click();
      await page.keyboard.type("300");
      await press(statusButton(page, label));
      await expect(statusButton(page, label)).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(await readThroughs(page, book.id)).toEqual([status]);
      expect(await loggedPlaces(page.request, book.id)).toEqual([300, 60]);
      await expect(card.getByRole("alert")).toHaveCount(0);
      expect(await seen()).toEqual([]);
    });
  }
}

test("“Want to read” over the last page keeps the review from before", async ({
  page,
}) => {
  const { book, card } = await openAtPage60(page);
  await setStatus(page.request, book.id, "abandoned", "2026-02-01");
  await rateBook(page.request, book.id, 2, "Too slow in the middle");
  await setStatus(page.request, book.id, "reading", "2026-03-01");
  await page.reload();
  await expect(card).toContainText("Page 60 of 300");
  await numberButton(page).click();
  await page.keyboard.type("300");
  await statusButton(page, "Want to read").click();
  await expect(statusButton(page, "Want to read")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(await loggedPlaces(page.request, book.id)).toEqual([300, 60]);

  await finishBook(page.request, book.id, today());
  expect((await readingOf(page, book.id)).current).toMatchObject({
    rating: 2,
    note: "Too slow in the middle",
  });
});

test("“Abandoned” wins over a last page that the card does not show yet", async ({
  page,
}) => {
  const { book, card } = await openAtPage60(page);
  const reloaded = Promise.withResolvers<void>();
  let isSaved = false;
  await page.route(`**/api/v1/reading/books/${book.id}`, async (route) => {
    if (isSaved && route.request().method() === "GET") await reloaded.promise;
    await route.continue();
  });
  await page.route(progressOf, async (route) => {
    const response = await route.fetch();
    isSaved = true;
    await route.fulfill({ response });
  });
  await numberButton(page).click();
  await page.keyboard.type("300");
  await page.keyboard.press("Enter");
  await expect(toasts(page)).toContainText("Marked “Dune” as read");
  await expect(statusButton(page, "Reading")).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await statusButton(page, "Abandoned").click();
  await expect(toasts(page)).toContainText("Gave up “Dune”");
  reloaded.resolve();
  await expect(statusButton(page, "Abandoned")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(card.getByRole("alert")).toHaveCount(0);
  expect(await readThroughs(page, book.id)).toEqual(["abandoned"]);
  expect(await loggedPlaces(page.request, book.id)).toEqual([300, 60]);
});

for (const { name, label, value, endedOn, undone } of [
  {
    name: "another day",
    label: "Read on",
    value: "2026-02-01",
    endedOn: "2026-02-01",
    undone: "Page 60 of 300",
  },
  {
    name: "another page",
    label: "I am on page",
    value: "290",
    endedOn: today(),
    undone: "Page 290 of 300",
  },
]) {
  test(`the last page under way tells of the finish when the dialog saves ${name}`, async ({
    page,
  }) => {
    const { book, card } = await openAtPage60(page);
    const saved = Promise.withResolvers<void>();
    await page.route(progressOf, async (route) => {
      await saved.promise;
      await route.continue();
    });
    await numberButton(page).click();
    await page.keyboard.type("300");
    await page.keyboard.press("Enter");
    await card.getByRole("button", { name: "Update progress" }).click();
    const dialog = page.getByRole("dialog", { name: "Update progress" });
    await expect(dialog.getByLabel("I am on page")).toHaveValue("300");
    await dialog.getByLabel(label).fill(value);
    await dialog.getByRole("button", { name: "Save" }).click();
    saved.resolve();
    await expect(toasts(page)).toContainText("Marked “Dune” as read");
    await expect(dialog).toBeHidden();
    const { current } = await readingOf(page, book.id);
    expect(current).toMatchObject({ status: "read", endedOn });

    await toasts(page).getByRole("button", { name: "Undo" }).click();
    await expect(card).toContainText(undone);
  });
}

test("the dialog opens with the last page typed", async ({ page }) => {
  const { book, card } = await openAtPage60(page);
  const saved = Promise.withResolvers<void>();
  await page.route(progressOf, async (route) => {
    await saved.promise;
    await route.continue();
  });
  await numberButton(page).click();
  await page.keyboard.type("300");
  await card
    .getByRole("button", { name: "Update progress" })
    .click({ delay: 300 });
  const dialog = page.getByRole("dialog", { name: "Update progress" });
  await expect(dialog.getByLabel("I am on page")).toHaveValue("300");
  await dialog.getByRole("button", { name: "Save" }).click();
  saved.resolve();
  await expect(toasts(page)).toContainText("Marked “Dune” as read");
  expect(await loggedPlaces(page.request, book.id)).toEqual([300, 60]);
});

test("moving the bar drops a page typed before that failed", async ({
  page,
}) => {
  const { book, card } = await openAtPage60(page);
  const typePageThatFails = async () => {
    await page.route(progressOf, (route) => route.abort(), { times: 1 });
    await numberButton(page).click();
    await page.keyboard.type("90");
    await page.keyboard.press("Enter");
    await expect(card.getByRole("button", { name: "Try again" })).toBeVisible();
    await expect(numberField(page)).toHaveValue("90");
  };

  await typePageThatFails();
  await dragEdge(edge(page), 0.3);
  await expect(numberField(page)).toHaveCount(0);
  await expect(undoMove(page)).toBeVisible();
  // What was typed would follow within this time.
  await page.waitForTimeout(300);
  await expect(card).toContainText("Page 180 of 300");
  expect(await loggedPlaces(page.request, book.id)).toEqual([180, 60]);
  await undoMove(page).click();
  await expect(card).toContainText("Page 60 of 300");
  await expect(undoMove(page)).toBeHidden();

  await typePageThatFails();
  await edge(page).focus();
  await page.keyboard.press("PageUp");
  await expect(numberField(page)).toHaveCount(0);
  await expect(edge(page)).toHaveAttribute("aria-valuenow", "100");
  await card.getByRole("button", { name: "Update progress" }).click();
  const dialog = page.getByRole("dialog", { name: "Update progress" });
  await expect(dialog.getByLabel("I am on page")).toHaveValue("100");
  await page.waitForTimeout(300);
  expect(await loggedPlaces(page.request, book.id)).toEqual([100, 60]);
});

test("moving the bar drops the last page typed before", async ({ page }) => {
  const { book, card } = await openAtPage60(page);
  await numberButton(page).click();
  await page.keyboard.type("300");
  await dragEdge(edge(page), 0.1);
  await expect(undoMove(page)).toBeVisible();
  await page.waitForTimeout(300);
  await expect(card).toContainText("Page 90 of 300");
  expect(await loggedPlaces(page.request, book.id)).toEqual([90, 60]);
});

test("a field that nobody typed in gives way to a page from elsewhere", async ({
  page,
}) => {
  const { book, card, sent } = await openAtPage60(page);
  await numberButton(page).click();
  await expect(numberField(page)).toHaveValue("60");
  // Read on the phone in the meantime.
  await addProgress(page.request, book.id, today(), 95);
  await page.evaluate(() =>
    window.dispatchEvent(new Event("visibilitychange")),
  );
  await expect(edge(page)).toHaveAttribute("aria-valuenow", "95");
  await card.getByRole("heading", { name: "Reading" }).click();
  await expect(numberField(page)).toHaveCount(0);
  await expect(card).toContainText("Page 95 of 300");
  await page.waitForTimeout(300);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(sent).toEqual([]);
});

test("a failed page is still there when the dialog cannot save either", async ({
  page,
}) => {
  const { book, card, sent } = await openAtPage60(page);
  const retry = card.getByRole("button", { name: "Try again" });
  await page.route(progressOf, (route) => route.abort());
  await dragEdge(edge(page), 0.1);
  await expect(retry).toBeVisible();
  await card.getByRole("button", { name: "Update progress" }).click();
  const dialog = page.getByRole("dialog", { name: "Update progress" });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  // The one of the bar, and the one of the dialog.
  expect(sent).toEqual(["POST 90", "POST 90"]);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(card).toContainText("Page 90 of 300");

  await page.unroute(progressOf);
  await retry.click();
  await expect(undoMove(page)).toBeVisible();
  expect(await loggedPlaces(page.request, book.id)).toEqual([90, 60]);
});

test("a page that arrives while the dialog saves is not passed unseen", async ({
  page,
}) => {
  const { book, card } = await openAtPage60(page);
  const saved = Promise.withResolvers<void>();
  await page.route(progressOf, async (route) => {
    await saved.promise;
    await route.continue();
  });
  await numberButton(page).click();
  await page.keyboard.type("90");
  await page.keyboard.press("Enter");
  await card.getByRole("button", { name: "Update progress" }).click();
  const dialog = page.getByRole("dialog", { name: "Update progress" });
  await dialog.getByLabel("I am on page").fill("85");
  const save = dialog.getByRole("button", { name: "Save" });
  await save.click();
  saved.resolve();
  await expect(dialog).toContainText("stays your progress");
  await expect(save).not.toHaveAttribute("aria-busy", "true");
  expect(await loggedPlaces(page.request, book.id)).toEqual([90, 60]);

  await save.click();
  await expect(dialog).toBeHidden();
  expect(await loggedPlaces(page.request, book.id)).toEqual([90, 85, 60]);
});

test("a day refused after the last page is said with the finish", async ({
  page,
}) => {
  const { book, card } = await openAtPage60(page);
  const saved = Promise.withResolvers<void>();
  await page.route(progressOf, async (route) => {
    await saved.promise;
    await route.continue();
  });
  await numberButton(page).click();
  await page.keyboard.type("300");
  await page.keyboard.press("Enter");
  await card.getByRole("button", { name: "Update progress" }).click();
  const dialog = page.getByRole("dialog", { name: "Update progress" });
  await dialog.getByLabel("Read on").fill("2025-12-01");
  await dialog.getByRole("button", { name: "Save" }).click();
  saved.resolve();
  await expect(toasts(page)).toContainText(
    "Marked “Dune” as read. The end date cannot be before the start date.",
  );
  await expect(dialog).toBeHidden();
  expect((await readingOf(page, book.id)).current).toMatchObject({
    status: "read",
    endedOn: today(),
  });
  await toasts(page).getByRole("button", { name: "Undo" }).click();
  await expect(card).toContainText("Page 60 of 300");
});

for (const status of [408, 429]) {
  test(`a page held off with ${status} is tried again before a status`, async ({
    page,
  }) => {
    const { book, card } = await openAtPage60(page);
    await page.route(
      progressOf,
      (route) => route.fulfill({ status, body: "" }),
      { times: 1 },
    );
    await dragEdge(edge(page), 0.1);
    await expect(card.getByRole("button", { name: "Try again" })).toBeVisible();
    await statusButton(page, "Abandoned").click();
    await expect.poll(() => readThroughs(page, book.id)).toEqual(["abandoned"]);
    expect(await loggedPlaces(page.request, book.id)).toEqual([90, 60]);
  });
}

test("clearing wins over the last page still under way", async ({ page }) => {
  await page.clock.install();
  const { book } = await openAtPage60(page);
  const saved = Promise.withResolvers<void>();
  await page.route(progressOf, async (route) => {
    await saved.promise;
    await route.continue();
  });
  await numberButton(page).click();
  await page.keyboard.type("300");
  await page.keyboard.press("Enter");
  await clearStatus(page);
  const reloaded = page.waitForResponse(
    (response) =>
      response.request().method() === "GET" &&
      response.url().endsWith(`/reading/books/${book.id}`),
  );
  saved.resolve();
  await reloaded;
  await page.waitForTimeout(300);
  expect(await readThroughs(page, book.id)).toEqual(["read"]);
  await expect(undoClearing(page)).toBeVisible();
  await expect(toasts(page).getByRole("listitem")).toHaveCount(0);

  await sendDeletions(page);
  await expect.poll(() => readThroughs(page, book.id)).toEqual([undefined]);
});

for (const { name, change, entries } of [
  {
    name: "another page",
    change: async (dialog: Locator) => {
      await dialog.getByLabel("I am on page").fill("85");
      await dialog.getByRole("button", { name: "Save" }).click();
    },
    entries: [
      { page: 85, date: today() },
      { page: 60, date: "2026-01-10" },
    ],
  },
  {
    name: "another day",
    change: async (dialog: Locator) => {
      await dialog.getByLabel("Read on").fill("2026-02-01");
      await dialog.getByRole("button", { name: "Save" }).click();
    },
    entries: [
      { page: 90, date: "2026-02-01" },
      { page: 60, date: "2026-01-10" },
    ],
  },
  {
    name: "a finish",
    change: (dialog: Locator) =>
      dialog.getByRole("button", { name: "I finished the book" }).click(),
    entries: [
      { page: 300, date: today() },
      { page: 90, date: today() },
      { page: 60, date: "2026-01-10" },
    ],
  },
]) {
  test(`a page that failed is followed by ${name} from the dialog`, async ({
    page,
  }) => {
    const { book, card } = await openAtPage60(page);
    await page.route(progressOf, (route) => route.abort(), { times: 1 });
    await numberButton(page).click();
    await page.keyboard.type("90");
    await page.keyboard.press("Enter");
    await expect(card.getByRole("button", { name: "Try again" })).toBeVisible();
    await card.getByRole("button", { name: "Update progress" }).click();
    const dialog = page.getByRole("dialog", { name: "Update progress" });
    await expect(dialog.getByLabel("I am on page")).toHaveValue("90");
    await change(dialog);
    await expect(dialog).toBeHidden();
    await expect(card.getByRole("alert")).toHaveCount(0);
    await expect(numberField(page)).toHaveCount(0);
    // A second save would follow within this time.
    await page.waitForTimeout(300);
    const { current } = await readingOf(page, book.id);
    expect(current.entries).toMatchObject(entries);
  });
}

test("giving up after the last page was typed can be undone", async ({
  page,
}) => {
  const { book, card } = await openAtPage60(page);
  await numberButton(page).click();
  await page.keyboard.type("300");
  await statusButton(page, "Abandoned").click({ delay: 300 });
  await expect(toasts(page)).toContainText("Gave up “Dune”");
  await expect(card).toContainText("Page 300 of 300");
  await toasts(page).getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => readThroughs(page, book.id)).toEqual(["reading"]);
  await expect(card).toContainText("Page 300 of 300");
});

test("a page saved in the dialog ends the undo of the one before", async ({
  page,
}) => {
  const { book, card } = await openAtPage60(page);
  await dragEdge(edge(page), 0.1);
  await expect(undoMove(page)).toBeVisible();
  await card.getByRole("button", { name: "Update progress" }).click();
  await page.keyboard.type("120");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(card).toContainText("Page 120 of 300");
  await expect(undoMove(page)).toBeHidden({ timeout: 1000 });
  expect(await loggedPlaces(page.request, book.id)).toEqual([120, 90, 60]);
});

test("a page that gets no answer does not hold back Finished for good", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    AbortSignal.timeout = (ms) => timeout(ms / 20);
  });
  const { book } = await openAtPage60(page);
  const other = await createBook(page, { title: "Emma", copy: {} });
  await setStatus(page.request, other.id, "reading");
  await page.goto("/reading");
  const row = (title: string) =>
    page.getByRole("listitem").filter({ hasText: title });
  await page.route(progressOf, () => {});
  await dragEdge(row("Dune").getByRole("slider"), 0.1);
  await row("Dune").getByRole("button", { name: "Finished" }).click();
  await expect(
    row("Dune").getByRole("button", { name: "Try again" }),
  ).toBeVisible();
  await row("Emma").getByRole("button", { name: "Finished" }).click();
  await expect.poll(() => readThroughs(page, other.id)).toEqual(["read"]);
  expect(await readThroughs(page, book.id)).toEqual(["reading"]);
});

test("clearing the status takes away the offer to undo a page", async ({
  page,
}) => {
  const { card } = await openAtPage60(page);
  await page.goto("/reading");
  await dragEdge(page.getByRole("slider", { name: "Page: Dune" }), 0.1);
  await page.getByRole("link", { name: "Dune" }).last().click();
  await expect(toasts(page)).toContainText("Dune: Page 90 of 300");
  await expect(card).toContainText("Page 90 of 300");
  await clearStatus(page);
  await expect(toasts(page).getByRole("listitem")).toHaveCount(0, {
    timeout: 1000,
  });
  await expect(undoClearing(page)).toBeVisible();
});

test("a page can no longer be undone while the book is being finished", async ({
  page,
}) => {
  const { card } = await openAtPage60(page);
  await dragEdge(edge(page), 0.1);
  await expect(undoMove(page)).toBeVisible();
  const finished = Promise.withResolvers<void>();
  await page.route("**/api/v1/reading/books/*/finish", async (route) => {
    await finished.promise;
    await route.abort();
  });
  await clickFinished(page);
  await expect(undoMove(page)).toBeHidden({ timeout: 1000 });
  await expect(card).toContainText("Page 90 of 300");
  finished.resolve();
  await expect(card.getByRole("alert")).toBeVisible();
  await expect(card).toContainText("Page 90 of 300");
});

test("a cleared status takes no drag, and its undo brings the page back", async ({
  page,
}) => {
  const { book, card, sent } = await openAtPage60(page);
  const { x, y, width, height } = (await edge(page).boundingBox()) ?? {
    ...{ x: 0, y: 0, width: 0, height: 0 },
  };
  await dragEdge(edge(page), 0.1);
  await expect(undoMove(page)).toBeVisible();
  await clearStatus(page);
  // One undo is enough: that of the page would seem to be the clearing's.
  await expect(toasts(page).getByRole("button")).toHaveCount(0, {
    timeout: 1000,
  });

  await expect(edge(page)).toHaveCount(0);
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + width, y + height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(undoClearing(page)).toBeVisible();

  await undoClearing(page).click();
  await expect(card).toContainText("Page 90 of 300");
  expect(sent).toEqual(["POST 90"]);
  expect(await loggedPlaces(page.request, book.id)).toEqual([90, 60]);
});

test("closing the tab during a save sends the clearing too", async ({
  page,
}) => {
  const { book, sent } = await openAtPage60(page);
  await page.route("**/progress", () => {}, { times: 1 });
  await dragEdge(edge(page), 0.1);
  await expect.poll(() => sent).toEqual(["POST 90"]);
  await clearStatus(page);
  const deletions = deletionsOf(page);
  await page.goto("about:blank");
  // Chromium does not report a request that outlives its page, and WebKit
  // loses it while Playwright holds back another one.
  const isSent = async () =>
    deletions.length > 0 || !(await readingOf(page, book.id)).current;
  await expect.poll(isSent).toBe(true);
});

test("a page refused after the status was cleared says so", async ({
  page,
}) => {
  const { card } = await openAtPage60(page);
  const cleared = Promise.withResolvers<void>();
  await page.route("**/api/v1/reading/books/*/progress", async (route) => {
    await cleared.promise;
    await route.abort();
  });
  await dragEdge(edge(page), 0.1);
  await clearStatus(page);
  cleared.resolve();
  await expect(toasts(page).getByRole("listitem")).toBeVisible();
  await undoClearing(page).click();
  await expect(card).toContainText("Page 60 of 300");
});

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
  await expect(card).toContainText("Page 0 of 896");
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
  await expect(card).toContainText("Page 0");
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

test("the time in an audiobook is dragged by the minute", async ({ page }) => {
  const book = await openBook(page, { duration: hours(10) });
  await setStatus(page.request, book.id, "reading", "2026-01-01");
  await addTimeProgress(page.request, book.id, "2026-01-10", hours(3) + 5000);
  await page.reload();
  const card = yourReading(page);
  const bar = card.getByRole("slider", { name: "Time: Dune" });
  await dragEdge(bar, 0.1);
  await expect(card).toContainText("4:00:00 of 10:00:00");
  await expect(undoMove(page)).toBeVisible();
  // Typing a time takes the dialog.
  await expect(numberButton(page)).toHaveCount(0);

  await bar.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(bar).toHaveAttribute("aria-valuetext", "3:59:00 of 10:00:00");
  await expect(undoMove(page)).toBeHidden();
  await expect(undoMove(page)).toBeVisible();
  expect(await loggedPlaces(page.request, book.id)).toEqual([
    hours(4) - 60_000,
    hours(3) + 5000,
  ]);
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
async function openBookInTwoForms(page: Page, pageCount?: number) {
  await setupAdmin(page);
  const room = await createLocation(page, "Living room");
  const shelf = await createLocation(page, "Big shelf", room.id);
  const book = await createBook(page, {
    title: "Dune",
    pageCount,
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

test("typing the last page of a book in two forms asks once", async ({
  page,
}) => {
  await openBookInTwoForms(page, 300);
  const answers: number[] = [];
  page.on("response", (response) => {
    if (response.url().endsWith("/progress")) answers.push(response.status());
  });
  await numberButton(page).click();
  await page.keyboard.type("300");
  await page.keyboard.press("Enter");
  const question = formatQuestion(page);
  await question.getByRole("button", { name: /^Print/ }).click();
  await expect(question).toBeHidden();
  await expect(toasts(page)).toContainText("Marked “Dune” as read");
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(answers).toEqual([200]);
});

test("the last page typed and then Finished asks once", async ({ page }) => {
  const book = await openBookInTwoForms(page, 300);
  await numberButton(page).click();
  await page.keyboard.type("300");
  await yourReading(page)
    .getByRole("button", { name: "Finished", exact: true })
    .click({ delay: 300 });
  const question = formatQuestion(page);
  await question.getByRole("button", { name: /^Print/ }).click();
  await expect(question).toBeHidden();
  await expect(toasts(page)).toContainText("Marked “Dune” as read");
  await page.waitForTimeout(500);
  await expect(question).toBeHidden();
  expect(await loggedPlaces(page.request, book.id)).toEqual([300]);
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
