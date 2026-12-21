import { type APIRequestContext, expect, type Locator } from "@playwright/test";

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

/** Rates a finished book (1–5, or null) and sets its note. */
export async function rateBook(
  request: APIRequestContext,
  bookId: string,
  rating: number | null,
  note: string | null = null,
) {
  const res = await request.put(`/api/v1/reading/books/${bookId}/review`, {
    data: { rating, note },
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

/** Today in the browser's sense, as `YYYY-MM-DD`. */
export function today() {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Each name is visible in its button and not cut off. */
export async function expectLabelsFit(
  group: Locator,
  names: (string | RegExp)[],
) {
  for (const name of names) {
    const button = group.getByRole("button", { name, exact: true });
    const text = button.getByText(name);
    await expect(text).toBeVisible();
    const fits = await button.evaluate((element) => {
      const label = element.querySelector("span");
      if (!label) return false;
      const box = element.getBoundingClientRect();
      const inner = label.getBoundingClientRect();
      return (
        element.scrollWidth <= element.clientWidth &&
        inner.left >= box.left &&
        inner.right <= box.right &&
        inner.height <= box.height
      );
    });
    expect(fits, `${name} fits its button`).toBe(true);
  }
}
