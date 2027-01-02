import {
  type APIRequestContext,
  expect,
  type Locator,
  type Page,
} from "@playwright/test";

// Seeding helpers for reading: they call the API as the user signed in to
// `request` (`page.request` after `setupAdmin`, or `signIn` below).

/** `date` is the day the status changed, today when left out. */
export async function setStatus(
  request: APIRequestContext,
  bookId: string,
  status: "want" | "reading" | "abandoned",
  date = today(),
) {
  const res = await request.put(`/api/v1/reading/books/${bookId}`, {
    data: { status, date },
  });
  expect(res.status()).toBe(200);
}

/** Marks a book as read; `date` null means the date is not known. */
export async function finishBook(
  request: APIRequestContext,
  bookId: string,
  date: string | null,
) {
  const res = await request.post(`/api/v1/reading/books/${bookId}/finish`, {
    data: { date },
  });
  expect(res.status()).toBe(200);
}

/** Rates a finished book (1–5, or null) and sets its note and format. */
export async function rateBook(
  request: APIRequestContext,
  bookId: string,
  rating: number | null,
  note: string | null = null,
  format?: "print" | "ebook" | "audiobook",
) {
  const res = await request.put(`/api/v1/reading/books/${bookId}/review`, {
    data: { rating, note, format },
  });
  expect(res.status()).toBe(200);
}

/** Records the page reached; the status must be "reading". */
export async function addProgress(
  request: APIRequestContext,
  bookId: string,
  date: string,
  page: number,
) {
  const res = await request.post(`/api/v1/reading/books/${bookId}/progress`, {
    data: { date, page },
  });
  expect(res.status()).toBe(200);
}

/** Records the time reached in an audiobook, in milliseconds. */
export async function addTimeProgress(
  request: APIRequestContext,
  bookId: string,
  date: string,
  time: number,
) {
  const res = await request.post(`/api/v1/reading/books/${bookId}/progress`, {
    data: { date, time },
  });
  expect(res.status()).toBe(200);
}

/** A separate API session for another member, e.g. from `createMember`. */
export async function signIn(
  request: APIRequestContext,
  member: { email: string; password: string },
) {
  const res = await request.post("/api/v1/session", {
    data: { email: member.email, password: member.password },
  });
  expect(res.status()).toBe(200);
}

/**
 * Today in the browser's sense, as `YYYY-MM-DD`; the day of `now` for a test
 * that stopped the clock.
 */
export function today(now = new Date()) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** The places of the current read-through's entries, the latest first. */
export async function loggedPlaces(request: APIRequestContext, bookId: string) {
  const res = await request.get(`/api/v1/reading/books/${bookId}`);
  expect(res.status()).toBe(200);
  const { current } = await res.json();
  return (
    current.entries as { page: number | null; time: number | null }[]
  ).map(({ page, time }) => page ?? time);
}

/** Holds the bar of a place reached and moves it by a share of its width. */
export async function holdEdge(bar: Locator, share: number) {
  const page = bar.page();
  await bar.scrollIntoViewIfNeeded();
  // WebKit reports whole pixels, so a share of the width has to be one.
  await bar.evaluate((element: HTMLElement) => {
    element.style.width = `${Math.floor(element.offsetWidth / 20) * 20}px`;
  });
  const box = await bar.boundingBox();
  if (!box) throw new Error("the bar is not on the page");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + share * box.width, y, { steps: 5 });
  return { x, y };
}

/** Drags the bar of a place reached by a share of its width. */
export async function dragEdge(bar: Locator, share: number) {
  await holdEdge(bar, share);
  await bar.page().mouse.up();
}

/** What is sent to log or remove progress from now on, such as "POST 90". */
export function watchProgress(page: Page) {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (!/\/progress(\/|$)/.test(new URL(request.url()).pathname)) return;
    const { page: reached, time } = request.postDataJSON() ?? {};
    sent.push([request.method(), reached ?? time].join(" ").trim());
  });
  return sent;
}

/** The window of a book just finished. */
export const moment = (page: Page, title = "Dune") =>
  page.getByRole("dialog", { name: `You finished ${title}` });

export const closeMoment = (page: Page, title?: string) =>
  moment(page, title)
    .getByRole("button", { name: "Done", exact: true })
    .click();

export const notFinished = (page: Page, title?: string) =>
  moment(page, title).getByRole("button", { name: "Not finished yet" }).click();

/** The button in the head of a book's page that says your status. */
export const statusButton = (page: Page) =>
  page.getByRole("button", { name: /^Status: / });

/** Picks a status from the button's menu. */
export async function chooseStatus(
  page: Page,
  name: "Want to read" | "Reading" | "Read" | "Abandoned" | "Read again",
) {
  await statusButton(page).click();
  await page.getByRole("menuitemradio", { name, exact: true }).click();
}

export const expectStatus = (page: Page, name: string) =>
  expect(statusButton(page)).toHaveAccessibleName(`Status: ${name}`);

/** "Undo" under the status button, for a moment after a change. */
export const statusUndo = (page: Page) =>
  page.getByRole("button", { name: "Undo: Reading status" });
