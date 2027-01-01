import type { Page } from "@playwright/test";
import {
  createMember,
  expect,
  openSettings,
  setupAdmin,
  test,
} from "../fixtures.ts";
import { toasts } from "../toast.ts";

async function wishFor(page: Page, title: string, isbns: string[] = []) {
  const res = await page.request.post("/api/v1/books", {
    data: { title, authors: ["Michael Ende"], isbns, wantToRead: true },
  });
  expect(res.status()).toBe(201);
}

/** The page of whoever is signed in there. */
async function ownPage(page: Page) {
  const res = await page.request.get("/api/v1/session");
  const { user } = await res.json();
  return `/people/home/${user.id}`;
}

async function openShareDialog(page: Page) {
  await page.goto(await ownPage(page));
  return shareWishlist(page);
}

/** Opens the dialog on one's own page, which is already there. */
async function shareWishlist(page: Page) {
  await page.getByRole("button", { name: "Share wishlist" }).click();
  return page.getByRole("dialog", { name: "Share wishlist" });
}

const linksSwitch = (page: Page) =>
  page.getByRole("switch", {
    name: "Wishlist links",
  });

/** Turns wishlist links on or off in the settings, without loading the page. */
async function turnLinks(page: Page, on: boolean) {
  await openSettings(page, "Household");
  await expect(linksSwitch(page)).toBeChecked({ checked: !on });
  const saved = page.waitForResponse("**/wishlist-link/setting");
  await linksSwitch(page).click();
  expect((await saved).status()).toBe(204);
  await expect(linksSwitch(page)).toBeChecked({ checked: on });
}

const book = (page: Page, title: string) =>
  page.getByRole("listitem").filter({ has: page.getByText(title) });

test("a shared book is taken for everybody but its wisher", async ({
  page,
  browser,
  baseURL,
}) => {
  await setupAdmin(page);
  await wishFor(page, "Momo", ["9783522202107"]);
  await wishFor(page, "Emma");

  const dialog = await openShareDialog(page);
  await dialog.getByRole("button", { name: "Create link" }).click();
  const url = await dialog.getByLabel("Link to your wishlist").inputValue();
  expect(url).toMatch(new RegExp(`^${baseURL}/wish/[\\w-]{32}$`));
  // Served from localhost, which nobody else can reach.
  await expect(dialog.getByText("only works at home")).toBeVisible();

  const visitor = await browser.newContext({ baseURL, locale: "en-US" });
  const theirs = await visitor.newPage();
  await theirs.goto(url);
  await expect(theirs).toHaveTitle("Mara’s wishlist · Hootshelf");
  await expect(
    theirs.getByRole("heading", { name: "Mara’s wishlist" }),
  ).toBeVisible();
  await expect(
    theirs.getByRole("link", { name: "Buy this book: Momo" }),
  ).toHaveAttribute("href", /9783522202107/);
  await theirs.getByRole("button", { name: "I’ll get this one: Momo" }).click();
  await expect(
    book(theirs, "Momo").getByText("You’re getting this one"),
  ).toBeVisible();

  // The same browser, on a second visit, knows its own mark.
  await theirs.reload();
  await expect(
    theirs.getByRole("button", { name: "Undo: Momo" }),
  ).toBeVisible();

  const another = await browser.newContext({ baseURL, locale: "en-US" });
  const other = await another.newPage();
  await other.goto(url);
  await expect(book(other, "Momo").getByText("Taken")).toBeVisible();
  await expect(
    other.getByRole("link", { name: "Buy this book: Momo" }),
  ).toHaveCount(0);

  // Its wisher, signed in, is told nothing and can change nothing.
  await page.goto(url);
  await expect(page.getByText("This is your own wishlist")).toBeVisible();
  await expect(book(page, "Momo")).toBeVisible();
  await expect(page.getByText("Taken", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button")).toHaveCount(0);

  const member = await createMember(page);
  const bens = await browser.newContext({ baseURL, locale: "en-US" });
  const ben = await bens.newPage();
  await ben.request.post("/api/v1/session", { data: member });
  const marasPage = await ownPage(page);
  await ben.goto(marasPage);
  await expect(book(ben, "Momo").getByText("Taken")).toBeVisible();
  // No book here offers to be bought: Momo is taken and Emma has no ISBN.
  await expect(ben.getByText("earns a commission")).toHaveCount(0);
  await ben.getByRole("button", { name: "I’ll get this one: Emma" }).click();
  await expect(
    book(ben, "Emma").getByText("You’re getting this one"),
  ).toBeVisible();

  await other.reload();
  await expect(book(other, "Emma").getByText("Taken")).toBeVisible();
  const free = other.getByRole("button", {
    name: "Make available again: Emma",
  });
  await free.click();
  const question = other.getByRole("dialog", {
    name: "Make this book available again?",
  });
  const keep = question.getByRole("button", { name: "Keep as taken" });
  await expect(keep).toBeFocused();
  // It knows here too which button was pressed.
  await expect(question).toHaveAttribute("style", /transform-origin/);
  await keep.click();
  await expect(free).toBeFocused();
  await free.click();
  await question.getByRole("button", { name: "Make available again" }).click();
  await expect(
    other.getByRole("button", { name: "I’ll get this one: Emma" }),
  ).toBeVisible();

  await visitor.close();
  await another.close();
  await bens.close();
});

test("the household's wishlists explain the buy link once", async ({
  page,
  browser,
  baseURL,
}) => {
  await setupAdmin(page);
  await wishFor(page, "Momo", ["9783522202107"]);
  await wishFor(page, "Emma", ["9780141439587"]);
  const member = await createMember(page);
  const bens = await browser.newContext({ baseURL, locale: "en-US" });
  const ben = await bens.newPage();
  await ben.request.post("/api/v1/session", { data: member });
  await ben.goto(await ownPage(page));
  await expect(ben.getByRole("link", { name: /^Buy this book/ })).toHaveCount(
    2,
  );
  await expect(ben.getByText("earns a commission")).toHaveCount(1);
  await bens.close();
});

test("a mark that came too late says so", async ({
  page,
  browser,
  baseURL,
}) => {
  await setupAdmin(page);
  await wishFor(page, "Momo");
  const created = await page.request.post("/api/v1/reading/wishlist-link", {
    data: {},
  });
  const { token } = await created.json();
  const pages = await Promise.all(
    [0, 1].map(async () => {
      const context = await browser.newContext({ baseURL, locale: "en-US" });
      const visitor = await context.newPage();
      await visitor.goto(`/wish/${token}`);
      return visitor;
    }),
  );
  const [first, second] = pages as [Page, Page];
  const take = (on: Page) =>
    on.getByRole("button", { name: "I’ll get this one: Momo" }).click();
  await expect(second.getByRole("heading", { level: 3 })).toBeVisible();
  await take(first);
  await expect(first.getByText("You’re getting this one")).toBeVisible();
  await take(second);
  await expect(
    second.getByText("Somebody else marked this book a moment ago."),
  ).toBeVisible();
  await expect(second.getByText("Taken", { exact: true })).toBeVisible();
  for (const visitor of pages) await visitor.context().close();
});

test("copying the link copies nothing but the link", async ({
  page,
  context,
  baseURL,
}, testInfo) => {
  // Only Chromium lets a test grant clipboard access.
  test.skip(testInfo.project.name !== "desktop", "needs clipboard access");
  await context.grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: baseURL,
  });
  await setupAdmin(page);
  await wishFor(page, "Momo");
  const dialog = await openShareDialog(page);
  await dialog.getByRole("button", { name: "Create link" }).click();
  const url = await dialog.getByLabel("Link to your wishlist").inputValue();

  await dialog.getByRole("button", { name: "Copy link" }).click();
  await expect(toasts(page)).toContainText("Link copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(url);
});

test("an admin turns links off and on again in the settings", async ({
  page,
  browser,
  baseURL,
}) => {
  await setupAdmin(page);
  const member = await createMember(page);
  await wishFor(page, "Momo");

  let dialog = await openShareDialog(page);
  await dialog.getByRole("button", { name: "Create link" }).click();
  const url = await dialog.getByLabel("Link to your wishlist").inputValue();
  await dialog.getByRole("button", { name: "Close" }).click();
  await turnLinks(page, false);
  // Back without loading the page: past the settings' two pages.
  await page.goBack();
  await page.goBack();
  await expect(page).toHaveURL(/\/people\/home\//);
  dialog = await shareWishlist(page);
  await expect(dialog.getByText("turned off here")).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Copy as text" }),
  ).toBeVisible();
  await expect(dialog.getByRole("button", { name: /link/i })).toHaveCount(0);

  const visitor = await browser.newContext({ baseURL, locale: "en-US" });
  const theirs = await visitor.newPage();
  await theirs.goto(url);
  await expect(theirs.getByText("This link no longer works")).toBeVisible();

  const bens = await browser.newContext({ baseURL, locale: "en-US" });
  const ben = await bens.newPage();
  await ben.request.post("/api/v1/session", { data: member });
  await ben.goto(await ownPage(page));
  await ben.getByRole("button", { name: "I’ll get this one: Momo" }).click();
  await expect(
    book(ben, "Momo").getByText("You’re getting this one"),
  ).toBeVisible();
  await wishFor(ben, "Emma");
  const bensDialog = await openShareDialog(ben);
  await expect(bensDialog.getByText("turned off here")).toBeVisible();

  // Turned on again, the old link works.
  await dialog.getByRole("button", { name: "Close" }).click();
  await turnLinks(page, true);
  // Back without loading the page: past the settings' two pages.
  await page.goBack();
  await page.goBack();
  await expect(page).toHaveURL(/\/people\/home\//);
  dialog = await shareWishlist(page);
  await expect(dialog.getByLabel("Link to your wishlist")).toHaveValue(url);
  // Ben's dialog, still open, catches up when he comes back to its tab.
  await ben.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await expect(
    bensDialog.getByRole("button", { name: "Create link" }),
  ).toBeVisible();
  await theirs.reload();
  await expect(book(theirs, "Momo").getByText("Taken")).toBeVisible();

  await visitor.close();
  await bens.close();
});

test("the switch for links acts at once, and goes back when it is refused", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/settings/users");
  let fail = () => {};
  const failing = new Promise<void>((resolve) => {
    fail = resolve;
  });
  await page.route("**/wishlist-link/setting", async (route) => {
    await failing;
    await route.abort();
  });

  await expect(
    page.getByText("Links already sent work only while this is on."),
  ).toBeVisible();
  await linksSwitch(page).focus();
  await page.keyboard.press("Space");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(linksSwitch(page)).not.toBeChecked();
  await expect(linksSwitch(page)).toHaveAttribute("aria-busy", "true");
  await expect(linksSwitch(page)).toHaveAttribute("aria-disabled", "true");
  await expect(linksSwitch(page)).toBeFocused();
  // Another press changes nothing while the first is being saved.
  await page.keyboard.press("Space");
  await expect(linksSwitch(page)).not.toBeChecked();
  fail();
  await expect(page.getByRole("alert")).toHaveText(
    "The server cannot be reached.",
  );
  await expect(linksSwitch(page)).toBeChecked();
  await expect(linksSwitch(page)).not.toHaveAttribute("aria-busy");
  await expect(linksSwitch(page)).toBeFocused();

  await page.unroute("**/wishlist-link/setting");
  await page.keyboard.press("Space");
  await expect(linksSwitch(page)).not.toBeChecked();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(linksSwitch(page)).not.toHaveAttribute("aria-busy");
  await page.reload();
  await expect(linksSwitch(page)).not.toBeChecked();
});

const linkField = (page: Page) => page.getByLabel("Link to your wishlist");
const undoSwitchOff = (page: Page) =>
  page.getByRole("button", { name: "Undo: Your link will be switched off" });

/** The Reading page's dialog with a link, and whether that link still works. */
async function shareLink(page: Page) {
  await setupAdmin(page);
  await wishFor(page, "Momo");
  const dialog = await openShareDialog(page);
  await dialog.getByRole("button", { name: "Create link" }).click();
  const url = await linkField(page).inputValue();
  const token = url.split("/").at(-1);
  const status = async () =>
    (await page.request.get(`/api/v1/wishlist/${token}`)).status();
  expect(await status()).toBe(200);
  return { dialog, url, status };
}

test("switching off the link can be undone, and until then it works", async ({
  page,
}) => {
  await page.clock.install();
  const { dialog, url, status } = await shareLink(page);
  const switchOff = dialog.getByRole("button", { name: "Switch off link" });
  await switchOff.click();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expect(undoSwitchOff(page)).toBeFocused();
  // No way to copy it or to make another one.
  await expect(linkField(page)).toHaveCount(0);
  await expect(
    dialog.getByRole("button", { name: /^(Copy|Create|Make).* link/ }),
  ).toHaveCount(0);
  await expect(switchOff).toHaveCount(0);
  await expect(
    dialog.getByRole("button", { name: "Copy as text" }),
  ).toBeVisible();

  // Also in a dialog that is opened again.
  await dialog.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Share wishlist" }).click();
  await expect(linkField(page)).toHaveCount(0);
  await undoSwitchOff(page).click();
  await expect(linkField(page)).toHaveValue(url);
  await expect(linkField(page)).toBeFocused();

  await switchOff.click();
  await page.clock.fastForward(9_000);
  expect(await status()).toBe(200);
  await page.clock.fastForward(1_000);
  await expect.poll(status).toBe(404);
  await expect(
    dialog.getByRole("button", { name: "Create link" }),
  ).toBeVisible();
  // Where the focus went when "Undo" was gone.
  await expect(
    dialog.getByRole("button", { name: "Copy as text" }),
  ).toBeFocused();

  await page.goto(url);
  await expect(
    page.getByRole("heading", { name: "This link no longer works" }),
  ).toBeVisible();
});

test("the focus stays in the window when the list is empty too", async ({
  page,
  baseURL,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  const made = await page.request.post("/api/v1/reading/wishlist-link", {
    headers: { origin: new URL(baseURL ?? "").origin },
  });
  expect(made.ok()).toBe(true);
  const dialog = await openShareDialog(page);
  await dialog.getByRole("button", { name: "Switch off link" }).click();
  await expect(undoSwitchOff(page)).toBeFocused();
  await page.clock.fastForward(10_000);
  await expect(
    dialog.getByRole("button", { name: "Create link" }),
  ).toBeVisible();
  await expect(dialog.locator(":focus")).toHaveCount(1);
});

test("a link that cannot be switched off comes back and says why", async ({
  page,
}) => {
  await page.clock.install();
  const { dialog, url, status } = await shareLink(page);
  await page.route("**/reading/wishlist-link", (route) =>
    route.request().method() === "DELETE" ? route.abort() : route.continue(),
  );
  await dialog.getByRole("button", { name: "Switch off link" }).click();
  await expect(undoSwitchOff(page)).toBeVisible();
  await page.clock.fastForward(10_000);
  await expect(toasts(page)).toContainText(
    "The link to your wishlist could not be switched off. The server cannot be reached.",
  );
  await expect(linkField(page)).toHaveValue(url);
  expect(await status()).toBe(200);
});

test("a book added under Wishlist is wished for", async ({ page }) => {
  await setupAdmin(page);
  await page.goto(await ownPage(page));
  await page.getByRole("link", { name: "Add a wish" }).click();
  const dialog = page.getByRole("dialog", { name: "Add a book" });
  await dialog.getByRole("tab", { name: "Enter by hand" }).click();
  await expect(
    dialog.getByRole("radio", { name: /reading list/i }),
  ).toBeChecked();
  await dialog.getByLabel("Title", { exact: true }).fill("Field Notes");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("region", { name: "Your wishlist" }),
  ).toContainText("Field Notes");
});

const wishes = (page: Page) =>
  page.getByRole("region", { name: "Your wishlist" });
const titles = (page: Page) =>
  wishes(page).locator("[data-drag] [data-title]").allTextContents();

test("your wishes are put in order, and the others see that order", async ({
  page,
  baseURL,
  browser,
  isMobile,
}) => {
  await setupAdmin(page);
  await wishFor(page, "Dune");
  await wishFor(page, "Momo");
  await wishFor(page, "Emma");
  await page.goto(await ownPage(page));
  await expect.poll(() => titles(page)).toEqual(["Emma", "Momo", "Dune"]);

  const move = wishes(page).getByRole("button", { name: "Move “Emma”" });
  await move.click();
  await page.getByRole("menuitem", { name: "Further back" }).click();
  await expect.poll(() => titles(page)).toEqual(["Momo", "Emma", "Dune"]);
  await expect(move).toBeFocused();
  await expect(toasts(page)).toContainText("Moved");
  await toasts(page).getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => titles(page)).toEqual(["Emma", "Momo", "Dune"]);

  await move.click();
  await page.getByRole("menuitem", { name: "To the end" }).click();
  await expect.poll(() => titles(page)).toEqual(["Momo", "Dune", "Emma"]);

  // A finger uses the menu: dragging it scrolls.
  if (!isMobile) {
    const row = (title: string) =>
      wishes(page).locator("[data-drag]").filter({ hasText: title });
    const from = await row("Emma").boundingBox();
    const to = await row("Momo").boundingBox();
    if (!from || !to) throw new Error("no rows");
    await page.mouse.move(from.x + 20, from.y + 20);
    await page.mouse.down();
    await page.mouse.move(to.x + 5, to.y + 20, { steps: 8 });
    await page.mouse.up();
    await expect.poll(() => titles(page)).toEqual(["Emma", "Momo", "Dune"]);
    await expect(page).toHaveURL(/\/people\/home\//);
  }
  const order = await titles(page);

  const created = await page.request.post("/api/v1/reading/wishlist-link", {
    data: {},
  });
  const { token } = await created.json();
  const visitor = await browser.newContext({ baseURL, locale: "en-US" });
  const theirs = await visitor.newPage();
  await theirs.goto(`/wish/${token}`);
  await expect(theirs.getByRole("heading", { level: 3 })).toHaveText(order);
  await visitor.close();
});
