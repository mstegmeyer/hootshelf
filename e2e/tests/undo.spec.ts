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

async function deleteGenre(page: Page, name: string) {
  await genres(page)
    .getByRole("button", { name: new RegExp(`^${name}`) })
    .click();
  await page
    .getByRole("region", { name })
    .getByRole("button", { name: "Delete genre" })
    .press("Enter");
}
const deleteFantasy = (page: Page) => deleteGenre(page, "Fantasy");

/** As when the page is left, but it stays and can be looked at. */
const pretendToLeave = (page: Page) =>
  page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent("pagehide", { persisted: true }),
    ),
  );

/** Counts the deletions that the page sends. */
function countDeletions(page: Page) {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "DELETE")
      sent.push(new URL(request.url()).pathname);
  });
  return sent;
}

/** Holds back the list of genres, so that it is the last answer to come. */
async function holdList(page: Page) {
  const release = Promise.withResolvers<void>();
  await page.route("**/api/v1/genres", async (route) => {
    await release.promise;
    await route.continue();
  });
  return release.resolve;
}

/** Notes each time that "Fantasy" is drawn, however short. */
async function watchFantasy(page: Page) {
  await genres(page).evaluate((list) => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    new MutationObserver(() => {
      const names = [...list.querySelectorAll("button")].map(
        (button) => button.textContent ?? "",
      );
      seen.push(...names.filter((name) => name.startsWith("Fantasy")));
    }).observe(list, { childList: true, subtree: true });
  });
  return () =>
    page.evaluate(() => (window as unknown as { seen: string[] }).seen);
}

/** The field "Name" of another genre, with a new name being typed. */
async function typeInHorror(page: Page) {
  await genres(page)
    .getByRole("button", { name: /^Horror/ })
    .click();
  const name = page.getByRole("region", { name: "Horror" }).getByLabel("Name");
  await name.fill("Horror and");
  await expect(name).toBeFocused();
  return name;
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
  await expect(genres(page).getByText("Fantasy deleted")).toBeVisible();
  await undo(page).click();
  await expect(fantasy(page)).toBeVisible();
  await expect(undo(page)).toHaveCount(0);
  expect(await genreKeys(page)).toContain("fantasy");

  await deleteFantasy(page);
  await expect(undo(page)).toBeVisible();
  await page.goto("about:blank");
  await expect.poll(() => genreKeys(page)).not.toContain("fantasy");
});

/** Notes each text that comes into the lasting region for screen readers. */
async function listen(page: Page) {
  await genres(page).waitFor();
  await page.evaluate(() => {
    const heard: string[] = [];
    Object.assign(window, { heard });
    for (const region of document.querySelectorAll("p[aria-live=polite]")) {
      new MutationObserver((changes) => {
        const isNew = changes.some(({ addedNodes }) => addedNodes.length > 0);
        if (isNew && region.textContent) heard.push(region.textContent);
      }).observe(region, { childList: true, subtree: true });
    }
  });
  return () =>
    page.evaluate(() => (window as unknown as { heard: string[] }).heard);
}

/** Deletes the first "Fantasy" while the focus is on something else. */
async function deleteFromElsewhere(page: Page) {
  await fantasy(page).first().click();
  const remove = page.getByRole("button", { name: "Delete genre" });
  await remove.waitFor();
  const elsewhere = page.getByRole("button", { name: "Add genre" });
  await elsewhere.focus();
  await remove.evaluate((button: HTMLElement) => button.click());
  await expect(remove).toHaveCount(0);
  await expect(elsewhere).toBeFocused();
}

test("a deletion is read out once: by the button, or without its focus by the region", async ({
  page,
}) => {
  await openGenres(page);
  const heard = await listen(page);
  await deleteFantasy(page);
  // Its name says it.
  await expect(undo(page)).toBeFocused();
  await undo(page).click();
  await expect(fantasy(page)).toBeFocused();
  expect(await heard()).toEqual([]);

  await deleteFromElsewhere(page);
  await expect.poll(heard).toEqual(["Fantasy deleted"]);
});

test("nothing of a deletion is left to read on the next page", async ({
  page,
}) => {
  await openGenres(page);
  await deleteFromElsewhere(page);
  await page.getByRole("link", { name: "Library", exact: true }).click();
  await expect(page).toHaveURL(/\/library$/);
  await expect(
    page.locator("[aria-live]").filter({ hasText: "Fantasy deleted" }),
  ).toHaveCount(0);
});

test("two deletions that are called the same are both read out", async ({
  page,
}) => {
  await page.route("**/api/v1/genres", async (route) => {
    const response = await route.fetch();
    const { items } = await response.json();
    const horror = items.find(
      (genre: { key: string }) => genre.key === "horror",
    );
    horror.name = "Fantasy";
    await route.fulfill({ response, json: { items } });
  });
  await openGenres(page);
  const heard = await listen(page);
  await deleteFromElsewhere(page);
  await deleteFromElsewhere(page);
  await expect(undo(page)).toHaveCount(2);
  await expect.poll(heard).toEqual(["Fantasy deleted", "Fantasy deleted"]);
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
  await deleteFantasy(page);
  await page.clock.fastForward(9_000);
  await expect(undo(page)).toBeVisible();
  expect(sent).toEqual([]);

  const releaseList = await holdList(page);
  const seen = await watchFantasy(page);
  await page.clock.fastForward(1_000);
  await expect.poll(() => genreKeys(page)).not.toContain("fantasy");
  await expect(undo(page)).toHaveCount(0);
  await expect(fantasy(page)).toHaveCount(0);
  // The focus was on Undo, and goes on with the next genre.
  const next = genres(page).getByRole("button", { name: /^Guide/ });
  await expect(next).toBeFocused();
  releaseList();
  await expect(genres(page).locator("li")).toHaveCount(23);
  await expect(fantasy(page)).toHaveCount(0);
  await expect(next).toBeFocused();
  expect(await seen()).toEqual([]);
  expect(sent).toHaveLength(1);
});

test("a deletion that ends leaves the focus where the user has gone", async ({
  page,
}) => {
  await page.clock.install();
  await openGenres(page);
  await deleteFantasy(page);
  await expect(undo(page)).toBeFocused();
  const releaseList = await holdList(page);
  await page.clock.fastForward(10_000);
  await expect(undo(page)).toHaveCount(0);
  const name = await typeInHorror(page);
  releaseList();
  await expect(genres(page).locator("li")).toHaveCount(23);
  await expect(name).toBeFocused();
  await expect(name).toHaveValue("Horror and");
});

test("a late refusal leaves the focus where the user has gone", async ({
  page,
}) => {
  await page.clock.install();
  await openGenres(page);
  const refuse = Promise.withResolvers<void>();
  await page.route("**/api/v1/genres/*", async (route) => {
    await refuse.promise;
    await route.fulfill({
      status: 500,
      json: { error: { code: "internal", message: "broken" } },
    });
  });
  await deleteFantasy(page);
  await expect(undo(page)).toBeFocused();
  await page.clock.fastForward(10_000);
  await expect(undo(page)).toHaveCount(0);
  const name = await typeInHorror(page);
  refuse.resolve();
  await expect(fantasy(page)).toBeVisible();
  await expect(name).toBeFocused();
  await expect(name).toHaveValue("Horror and");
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
  await expect(toasts(page)).toContainText(
    "Fantasy could not be deleted. Something went wrong. Please try again.",
  );
  await expect(fantasy(page)).toBeFocused();
});

test("the focus passes over rows that go at the same time", async ({
  page,
}) => {
  await openGenres(page);
  // No answer, so that the rows stay in the list.
  await page.route("**/api/v1/genres/*", () => {});
  await deleteGenre(page, "Guide");
  await deleteFantasy(page);
  await expect(undo(page)).toBeFocused();
  await pretendToLeave(page);
  await expect(undo(page)).toHaveCount(0);
  await expect(
    genres(page).getByRole("button", { name: /^Historical novel/ }),
  ).toBeFocused();
});

test("the focus leaves a list that is empty then", async ({ page }) => {
  await setupAdmin(page);
  const res = await page.request.get("/api/v1/genres");
  for (const genre of (await res.json()).items) {
    if (genre.key === "fantasy") continue;
    await page.request.delete(`/api/v1/genres/${genre.id}`);
  }
  await page.goto("/settings/genres");
  await deleteFantasy(page);
  await expect(undo(page)).toBeFocused();
  await pretendToLeave(page);
  await expect(page.getByText(/^No genres\./)).toBeVisible();
  await expect(page.getByRole("button", { name: "Add genre" })).toBeFocused();
});

test("a deleted thing stays away while its list cannot be fetched", async ({
  page,
}) => {
  await page.clock.install();
  await openGenres(page);
  await deleteFantasy(page);
  await expect(undo(page)).toBeVisible();
  await page.route("**/api/v1/genres", (route) => route.abort());
  await page.clock.fastForward(10_000);
  await expect.poll(() => genreKeys(page)).not.toContain("fantasy");
  const retry = page.getByRole("button", { name: "Try again" });
  await expect(async () => {
    await page.clock.runFor(5_000);
    await expect(retry).toBeVisible({ timeout: 100 });
  }).toPass();
  await expect(genres(page).locator("li")).toHaveCount(24);
  await expect(fantasy(page)).toHaveCount(0);
  await page.unroute("**/api/v1/genres");
  await retry.click();
  await expect(genres(page).locator("li")).toHaveCount(23);
  await expect(fantasy(page)).toHaveCount(0);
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
  // The browsers of the tests keep no page.
  await pretendToLeave(page);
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
  // Only the deletion is worth waiting for, not the list without it.
  await holdList(page);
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
