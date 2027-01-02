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

async function openShare(page: Page) {
  await page.goto(await ownPage(page));
  return unfoldShare(page);
}

/** Unfolds the sharing on one's own page, which is already there. */
async function unfoldShare(page: Page) {
  await page.getByRole("button", { name: "Share the list" }).click();
  return page.getByRole("region", { name: "Share the list" });
}

const openSwitch = (page: Page) =>
  page.getByRole("switch", { name: "Open to anyone with the link" });

const linkField = (page: Page) => page.getByLabel("Link to your wishlist");

/** Switches the link on and gives its address. */
async function createLink(page: Page) {
  await openSwitch(page).click();
  await expect(openSwitch(page)).toBeChecked();
  return linkField(page).inputValue();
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

  const share = await openShare(page);
  const url = await createLink(page);
  expect(url).toMatch(new RegExp(`^${baseURL}/wish/[\\w-]{32}$`));
  // Served from localhost, which nobody else can reach.
  await expect(share.getByText("only works at home")).toBeVisible();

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
  await expect(
    other.getByRole("button", { name: "I’ll get this one: Emma" }),
  ).toBeFocused();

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
    on.getByRole("button", { name: "I’ll get this one: Momo" }).press("Enter");
  await expect(second.getByRole("heading", { level: 3 })).toBeVisible();
  await take(first);
  await expect(first.getByText("You’re getting this one")).toBeVisible();
  await take(second);
  await expect(
    second.getByText("Somebody else marked this book a moment ago."),
  ).toBeVisible();
  await expect(second.getByText("Taken", { exact: true })).toBeVisible();
  await expect(
    second.getByRole("button", { name: "Make available again: Momo" }),
  ).toBeFocused();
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
  const share = await openShare(page);
  const url = await createLink(page);
  const copy = share.getByRole("button", { name: "Copy", exact: true });
  await copy.click();
  await expect(
    share.getByRole("button", { name: "Copied", exact: true }),
  ).toBeFocused();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(url);
  await expect(copy).toBeFocused();

  const asText = share.getByRole("button", { name: "Copy as text" });
  await asText.click();
  await expect(
    share.getByRole("button", { name: "Copied", exact: true }),
  ).toBeFocused();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
    "Momo",
  );
  await expect(asText).toBeFocused();
});

test("an admin turns links off and on again in the settings", async ({
  page,
  browser,
  baseURL,
}) => {
  await setupAdmin(page);
  const member = await createMember(page);
  await wishFor(page, "Momo");

  let share = await openShare(page);
  const url = await createLink(page);
  await turnLinks(page, false);
  // Back without loading the page: past the settings' two pages.
  await page.goBack();
  await page.goBack();
  await expect(page).toHaveURL(/\/people\/home\//);
  share = await unfoldShare(page);
  await expect(share.getByText("turned off here")).toBeVisible();
  await expect(
    share.getByRole("button", { name: "Copy as text" }),
  ).toBeVisible();
  await expect(share.getByRole("button", { name: /link/i })).toHaveCount(0);
  await expect(share.getByRole("switch")).toHaveCount(0);
  await expect(page.getByText("Nobody can open it now.")).toBeVisible();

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
  const bens_ = await openShare(ben);
  await expect(bens_.getByText("turned off here")).toBeVisible();

  // Turned on again, the old link works.
  await turnLinks(page, true);
  // Back without loading the page: past the settings' two pages.
  await page.goBack();
  await page.goBack();
  await expect(page).toHaveURL(/\/people\/home\//);
  await unfoldShare(page);
  await expect(linkField(page)).toHaveValue(url);
  // Ben's dialog, still open, catches up when he comes back to its tab.
  await ben.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await expect(openSwitch(ben)).not.toBeChecked();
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

const undoSwitchOff = (page: Page) =>
  page.getByRole("button", { name: "Undo: Your link will be switched off" });

/** One's own page with a link, and whether that link still works. */
async function shareLink(page: Page) {
  await setupAdmin(page);
  await wishFor(page, "Momo");
  const share = await openShare(page);
  const url = await createLink(page);
  const token = url.split("/").at(-1);
  const status = async () =>
    (await page.request.get(`/api/v1/wishlist/${token}`)).status();
  expect(await status()).toBe(200);
  return { share, url, status };
}

test("switching off the link can be undone, and until then it works", async ({
  page,
}) => {
  await page.clock.install();
  const { share, url, status } = await shareLink(page);
  const onOff = openSwitch(page);
  const closed = page.getByText("Nobody can open it now.");
  await expect(closed).toHaveCount(0);
  await onOff.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(onOff).not.toBeChecked();
  await expect(onOff).toBeFocused();
  await expect(closed).toBeVisible();
  await expect(undoSwitchOff(page)).toBeVisible();
  await expect(
    share.getByText("Switched on again, it gets a new address."),
  ).toBeVisible();
  // No way to copy it or to make another one.
  await expect(linkField(page)).toHaveCount(0);
  await expect(
    share.getByRole("button", { name: /^(Copy$|Send|More)/ }),
  ).toHaveCount(0);

  // Also when it is unfolded again.
  await page.getByRole("button", { name: "Share the list" }).click();
  await expect(share).toHaveCount(0);
  await page.getByRole("button", { name: "Share the list" }).click();
  await expect(linkField(page)).toHaveCount(0);
  await undoSwitchOff(page).click();
  await expect(linkField(page)).toHaveValue(url);
  await expect(linkField(page)).toBeFocused();
  await expect(closed).toHaveCount(0);

  // The switch takes it back too.
  await onOff.click();
  await onOff.click();
  await expect(linkField(page)).toHaveValue(url);

  await onOff.click();
  await page.clock.fastForward(9_000);
  expect(await status()).toBe(200);
  await page.clock.fastForward(1_000);
  await expect.poll(status).toBe(404);
  await expect(undoSwitchOff(page)).toHaveCount(0);
  await expect(onOff).not.toBeChecked();
  await expect(onOff).toBeFocused();

  await page.goto(url);
  await expect(
    page.getByRole("heading", { name: "This link no longer works" }),
  ).toBeVisible();
});

test("the focus stays where it was when the list is empty too", async ({
  page,
  baseURL,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  const made = await page.request.post("/api/v1/reading/wishlist-link", {
    headers: { origin: new URL(baseURL ?? "").origin },
  });
  expect(made.ok()).toBe(true);
  await openShare(page);
  await openSwitch(page).click();
  await expect(undoSwitchOff(page)).toBeVisible();
  await page.clock.fastForward(10_000);
  await expect(undoSwitchOff(page)).toHaveCount(0);
  await expect(openSwitch(page)).toBeFocused();
});

test("a link that cannot be switched off comes back and says why", async ({
  page,
}) => {
  await page.clock.install();
  const { url, status } = await shareLink(page);
  await page.route("**/reading/wishlist-link", (route) =>
    route.request().method() === "DELETE" ? route.abort() : route.continue(),
  );
  await openSwitch(page).click();
  await expect(undoSwitchOff(page)).toBeVisible();
  await page.clock.fastForward(10_000);
  await expect(toasts(page)).toContainText(
    "The link to your wishlist could not be switched off. The server cannot be reached.",
  );
  await expect(linkField(page)).toHaveValue(url);
  await expect(openSwitch(page)).toBeChecked();
  expect(await status()).toBe(200);
});

test("a new link is asked about first, and then replaces the old one", async ({
  page,
}) => {
  const { share, url, status } = await shareLink(page);
  const more = share.getByRole("button", { name: "More for the wishlist" });
  await more.click();
  await page.getByRole("menuitem", { name: "Make a new link" }).click();
  const question = page.getByRole("dialog", { name: "Make a new link?" });
  await expect(question.getByRole("button", { name: "Cancel" })).toBeFocused();
  await question.getByRole("button", { name: "Make a new link" }).click();
  await expect(
    question.getByRole("button", { name: "New link" }),
  ).toBeVisible();
  await expect(question).toHaveCount(0);
  await expect(more).toBeFocused();
  await expect(share.getByText("This is the new link.")).toBeVisible();
  await expect(linkField(page)).not.toHaveValue(url);
  expect(await status()).toBe(404);
});

test("a book added under Wishlist is wished for", async ({ page }) => {
  await setupAdmin(page);
  await page.goto(await ownPage(page));
  await page.getByRole("button", { name: "Add a wish" }).click();
  await page
    .getByRole("dialog", { name: "Find or add" })
    .getByRole("option", { name: "Enter a book by hand" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Find or add" });
  await expect(dialog.getByRole("radio", { name: "Wishlist" })).toBeChecked();
  await dialog.getByLabel("Title", { exact: true }).fill("Field Notes");
  await dialog.getByRole("button", { name: "Put on my wishlist" }).click();
  await expect(
    dialog.getByRole("heading", { name: /wishlist/i }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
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

const preview = (page: Page) =>
  page.getByRole("region", { name: "Mara’s wishlist" });

test("the wisher's preview is the public page, without what is taken", async ({
  page,
  browser,
  baseURL,
}) => {
  await setupAdmin(page);
  await wishFor(page, "Momo", ["9783522202107"]);
  await wishFor(page, "Emma");
  await openShare(page);
  const url = await createLink(page);

  const visitor = await browser.newContext({ baseURL, locale: "en-US" });
  const theirs = await visitor.newPage();
  await theirs.goto(url);
  const take = theirs.getByRole("button", { name: "I’ll get this one: Momo" });
  const before = await take.boundingBox();
  await take.press("Enter");
  const mine = theirs.getByRole("button", { name: /Undo: Momo/ });
  await expect(mine).toContainText("You’re getting this one");
  await expect(mine).toBeFocused();
  expect(await mine.boundingBox()).toEqual(before);
  await mine.press("Enter");
  await expect(take).toBeFocused();
  await take.click();
  await expect(mine).toBeVisible();

  const answers: Promise<string>[] = [];
  page.on("response", (response) => {
    if (response.url().includes("/api/")) {
      answers.push(response.text().catch(() => ""));
    }
  });
  await openShare(page);
  await expect(preview(page).getByRole("heading", { level: 3 })).toHaveText(
    await theirs.getByRole("heading", { level: 3 }).allTextContents(),
  );
  await expect(
    preview(page).getByText("I’ll get this one", { exact: true }),
  ).toHaveCount(2);
  await expect(preview(page).getByRole("button")).toHaveCount(0);
  await expect(preview(page).getByRole("link")).toHaveCount(0);
  // What visitors read, with nothing in it to press.
  await expect(preview(page)).toContainText("Books Mara would like to have.");
  await expect(preview(page)).toContainText("Would you like to give one?");
  await expect(preview(page)).toContainText("earns a commission");
  await expect(
    preview(page).getByText("Buy this book", { exact: true }),
  ).toHaveCount(1);
  await expect(page.getByText("Taken", { exact: true })).toHaveCount(0);
  await expect(
    page.getByText("Which ones are taken stays between the others."),
  ).toBeVisible();
  expect((await Promise.all(answers)).join()).not.toMatch(
    /"(mark|mine|taken)"/,
  );

  await theirs.setViewportSize({ width: 320, height: 700 });
  const overflow = () =>
    document.documentElement.scrollWidth - window.innerWidth;
  expect(await theirs.evaluate(overflow)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 320, height: 700 });
  expect(await page.evaluate(overflow)).toBeLessThanOrEqual(0);
  await visitor.close();
});

const notLoaded = "The wishlist could not be loaded";

test("the switched-off preview keeps its text at full strength", async ({
  page,
}) => {
  await setupAdmin(page);
  await wishFor(page, "Momo");
  await openShare(page);
  await expect(page.getByText("Nobody can open it now.")).toBeVisible();
  const strength = await preview(page)
    .getByRole("heading", { level: 3 })
    .evaluate((title) => {
      let opacity = 1;
      for (let at: Element | null = title; at; at = at.parentElement) {
        opacity *= Number(getComputedStyle(at).opacity);
      }
      return opacity;
    });
  expect(strength).toBe(1);
});

test("a link that cannot be loaded leaves the list as text", async ({
  page,
  context,
}) => {
  await setupAdmin(page);
  await wishFor(page, "Momo");
  let fail = () => {};
  const failing = new Promise<void>((resolve) => {
    fail = resolve;
  });
  await page.route("**/reading/wishlist-link", async (route) => {
    await failing;
    await route.abort();
  });
  const share = await openShare(page);
  const asText = share.getByRole("button", { name: "Copy as text" });
  await expect(share.getByText("Loading…")).toBeVisible();
  await expect(asText).toBeVisible();
  fail();
  const retry = share.getByRole("button", { name: "Try again" });
  await expect(share.getByText("The link could not be loaded.")).toBeVisible({
    timeout: 15_000,
  });
  await expect(asText).toBeVisible();
  await context.setOffline(true);
  await retry.click();
  await expect(share.getByText("You are offline.")).toBeVisible();
  await expect(asText).toBeVisible();
  await page.unroute("**/reading/wishlist-link");
  await context.setOffline(false);
  await expect(openSwitch(page)).toBeVisible();
});

test("wishes that cannot be loaded are said so, and asked for again", async ({
  page,
}) => {
  await setupAdmin(page);
  await wishFor(page, "Momo");
  await page.goto(await ownPage(page));
  await expect(wishes(page)).toContainText("Momo");
  // The page has its own list by now; sharing asks for all of them.
  const all = (url: URL) => url.pathname.endsWith("/reading/want");
  await page.route(all, (route) => route.abort());
  const share = await unfoldShare(page);
  await expect(share.getByText(notLoaded)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(notLoaded)).toHaveCount(2);
  await page.unroute(all);
  await share.getByRole("button", { name: "Try again" }).click();
  await expect(
    share.getByRole("button", { name: "Copy as text" }),
  ).toBeVisible();
  await expect(preview(page)).toContainText("Momo");
});

test("the switch waits while switching off is being sent", async ({ page }) => {
  await page.clock.install();
  await shareLink(page);
  let answer = () => {};
  const answered = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route("**/reading/wishlist-link", async (route) => {
    if (route.request().method() === "DELETE") await answered;
    await route.continue();
  });
  await openSwitch(page).click();
  await page.clock.fastForward(10_000);
  await expect(openSwitch(page)).toHaveAttribute("aria-busy", "true");
  await expect(openSwitch(page)).not.toBeChecked();
  answer();
  await expect(openSwitch(page)).not.toHaveAttribute("aria-busy");
});

test("switching on takes the link that another device made meanwhile", async ({
  page,
  baseURL,
}) => {
  await setupAdmin(page);
  await wishFor(page, "Momo");
  await openShare(page);
  await expect(openSwitch(page)).not.toBeChecked();
  const made = await page.request.post("/api/v1/reading/wishlist-link", {
    headers: { origin: new URL(baseURL ?? "").origin },
  });
  const { token } = await made.json();
  const url = await createLink(page);
  expect(url).toBe(`${baseURL}/wish/${token}`);
});

test("a new link under way keeps its question open and is said", async ({
  page,
}) => {
  const { share, url } = await shareLink(page);
  let answer = () => {};
  const answered = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route("**/reading/wishlist-link", async (route) => {
    if (route.request().method() === "POST") await answered;
    await route.continue();
  });
  await share.getByRole("button", { name: "More for the wishlist" }).click();
  await page.getByRole("menuitem", { name: "Make a new link" }).click();
  const question = page.getByRole("dialog", { name: "Make a new link?" });
  await question.getByRole("button", { name: "Make a new link" }).click();
  const cancel = question.getByRole("button", { name: "Cancel" });
  await expect(cancel).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Escape");
  await cancel.click({ force: true });
  await expect(question).toBeVisible();
  answer();
  await expect(question).toHaveCount(0);
  await expect(share.getByText("This is the new link.")).toBeVisible();
  await expect(linkField(page)).not.toHaveValue(url);
});
