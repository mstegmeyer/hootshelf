import type { Page } from "@playwright/test";
import {
  admin,
  createMember,
  expect,
  openAccountMenu,
  setupAdmin,
  test,
} from "../fixtures.ts";
import { toasts } from "../toast.ts";

/** The built-in genres that are left on the server. */
async function genreKeys(page: Page): Promise<string[]> {
  const res = await page.request.get("/api/v1/genres");
  expect(res.status()).toBe(200);
  const { items } = await res.json();
  return items.map((genre: { key: string }) => genre.key);
}

const genres = (page: Page) => page.getByRole("list", { name: "Genres" });
const fantasy = (page: Page) =>
  genres(page).getByRole("button", { name: /^Fantasy/ });
const undo = (page: Page) =>
  genres(page).getByRole("button", { name: "Undo: Fantasy deleted" });

async function openGenres(page: Page) {
  await setupAdmin(page);
  await page.goto("/settings/genres");
}

async function deleteFantasy(page: Page) {
  await fantasy(page).click();
  await page
    .getByRole("region", { name: "Fantasy" })
    .getByRole("button", { name: "Delete genre" })
    .press("Enter");
}

/** Counts the deletions that the page sends. */
function countDeletions(page: Page) {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "DELETE")
      sent.push(new URL(request.url()).pathname);
  });
  return sent;
}

async function signIn(page: Page, user: { email: string; password: string }) {
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password").fill(user.password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

test("a deletion can be taken back, and leaving the page sends it", async ({
  page,
}) => {
  await openGenres(page);
  await deleteFantasy(page);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(fantasy(page)).toHaveCount(0);
  await expect(genres(page).getByRole("status")).toHaveText("Fantasy deleted");
  await undo(page).click();
  await expect(fantasy(page)).toBeVisible();
  await expect(undo(page)).toHaveCount(0);
  expect(await genreKeys(page)).toContain("fantasy");

  await deleteFantasy(page);
  await expect(undo(page)).toBeVisible();
  await page.goto("about:blank");
  await expect.poll(() => genreKeys(page)).not.toContain("fantasy");
});

test("Undo takes the focus and gives it back to the row", async ({ page }) => {
  await openGenres(page);
  await deleteFantasy(page);
  await expect(undo(page)).toBeFocused();
  await expect(undo(page)).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(fantasy(page)).toBeFocused();

  // Safari does not focus a button that is clicked.
  await deleteFantasy(page);
  await undo(page).click();
  await expect(fantasy(page)).toBeFocused();
});

test("a deletion is sent once when its time is up, and never shows up again", async ({
  page,
}) => {
  await page.clock.install();
  await openGenres(page);
  const sent = countDeletions(page);
  const refreshed = Promise.withResolvers<void>();
  await deleteFantasy(page);
  await page.clock.fastForward(9_000);
  await expect(undo(page)).toBeVisible();
  expect(sent).toEqual([]);

  await page.route("**/api/v1/genres", async (route) => {
    await refreshed.promise;
    await route.continue();
  });
  await page.clock.fastForward(1_000);
  await expect.poll(() => genreKeys(page)).not.toContain("fantasy");
  await expect(undo(page)).toHaveCount(0);
  await expect(fantasy(page)).toHaveCount(0);
  // The focus was on Undo, and goes on with the next genre.
  await expect(
    genres(page).getByRole("button", { name: /^Guide/ }),
  ).toBeFocused();
  refreshed.resolve();
  await expect(genres(page).getByRole("listitem")).toHaveCount(23);
  await expect(fantasy(page)).toHaveCount(0);
  expect(sent).toHaveLength(1);
});

test("a refused deletion brings the thing back and says why", async ({
  page,
}) => {
  await page.clock.install();
  await openGenres(page);
  await page.route("**/api/v1/genres/*", (route) =>
    route.fulfill({
      status: 500,
      json: { error: { code: "internal", message: "broken" } },
    }),
  );
  await deleteFantasy(page);
  await expect(undo(page)).toBeFocused();
  await page.clock.fastForward(10_000);
  await expect(toasts(page)).toContainText("Something went wrong");
  await expect(fantasy(page)).toBeFocused();
});

test("a deletion waits while the user is on another page", async ({ page }) => {
  await page.clock.install();
  await openGenres(page);
  const sent = countDeletions(page);
  await deleteFantasy(page);
  await expect(undo(page)).toBeVisible();
  const library = page.getByRole("link", { name: "Library", exact: true });
  await library.click();
  await expect(page).toHaveURL(/\/library$/);
  await page.goBack();
  await expect(undo(page)).toBeVisible();
  await expect(undo(page)).not.toBeFocused();
  expect(sent).toEqual([]);

  await library.click();
  await expect(page).toHaveURL(/\/library$/);
  const refreshed = page.waitForResponse(
    (res) => new URL(res.url()).pathname === "/api/v1/genres",
  );
  await page.clock.fastForward(10_000);
  await refreshed;
  // The list as the page knows it, without waiting for the server.
  await page.route("**/api/v1/genres", () => {});
  await page.goBack();
  await expect(genres(page)).toBeVisible();
  expect(await genres(page).textContent()).not.toContain("Fantasy");
  expect(sent).toHaveLength(1);
});

test("a page that comes back with the Back button offers no Undo", async ({
  page,
}) => {
  await openGenres(page);
  const sent = countDeletions(page);
  const answer = Promise.withResolvers<void>();
  await page.route("**/api/v1/genres/*", async (route) => {
    await answer.promise;
    await route.continue();
  });
  await deleteFantasy(page);
  await expect(undo(page)).toBeVisible();
  // The browsers of the tests keep no page, so the page is only told so.
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent("pagehide", { persisted: true }),
    ),
  );
  await expect(undo(page)).toHaveCount(0);
  await expect(fantasy(page)).toHaveCount(0);
  answer.resolve();
  await expect(genres(page).getByRole("listitem")).toHaveCount(23);
  expect(sent).toHaveLength(1);
});

test("signing out sends what is held first", async ({ page }) => {
  await openGenres(page);
  await deleteFantasy(page);
  await expect(undo(page)).toBeVisible();
  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.request.post("/api/v1/session", {
    data: { email: admin.email, password: admin.password },
  });
  expect(await genreKeys(page)).not.toContain("fantasy");
});

test("what is held when the session ends is not deleted for the next user", async ({
  page,
  context,
}) => {
  await page.clock.install();
  await openGenres(page);
  const ben = await createMember(page);
  await deleteFantasy(page);
  await expect(undo(page)).toBeVisible();
  await context.clearCookies();
  await page.getByRole("link", { name: "Library", exact: true }).click();
  await expect(page).toHaveURL(/\/login/);
  await signIn(page, ben);
  await expect(page).toHaveURL(/\/library/);
  const sent = countDeletions(page);
  await page.clock.fastForward(20_000);
  expect(await genreKeys(page)).toContain("fantasy");
  expect(sent).toEqual([]);
});
