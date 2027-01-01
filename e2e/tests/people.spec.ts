import type { Locator, Page } from "@playwright/test";
import { createBook, createCopy, createLocation } from "../catalogue.ts";
import {
  bookMenu,
  createMember,
  december,
  expect,
  setLanguage,
  setupAdmin,
  stopClock,
  test,
} from "../fixtures.ts";
import { createContact, daysAgo, lendCopy, returnLoan } from "../loans.ts";
import { finishBook, setStatus, signIn } from "../reading.ts";
import { toasts } from "../toast.ts";

const section = (page: Page, name: string | RegExp) =>
  page.getByRole("region", { name });
const away = (page: Page) => section(page, /^Books that are away/);

/** The block of one person among the books that are away. */
const block = (page: Page, name: string) =>
  away(page)
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name, exact: true }) });

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole("button", { name, exact: true });

/** The names in the order of the page. */
const namesAway = (page: Page) => away(page).getByRole("heading", { level: 3 });

/** From the answer to the end of the check mark, when "Undo" shows. */
const checkMark = 1_500;
const undoTime = 6_000;

/**
 * Presses "It's back" and waits for the lists without the book: a test that
 * then moves the clock on would otherwise be faster than the server.
 */
async function bringBack(page: Page, title: string) {
  const refreshed = page.waitForResponse("**/api/v1/loans/lent?*");
  await button(away(page), `It's back: ${title}`).press("Enter");
  await expect(button(away(page), `Returned: ${title}`)).toBeVisible();
  await (await refreshed).finished();
}

async function lend(
  page: Page,
  title: string,
  contact: Parameters<typeof lendCopy>[2],
  startedOn?: string,
  dueOn?: string,
) {
  const book = await createBook(page, { title, copy: {} });
  const copyId = book.copies[0]?.id ?? "";
  return lendCopy(page, copyId, contact, startedOn, dueOn);
}

/** Another member with their own session. */
async function signInAs(
  page: Page,
  playwright: {
    request: { newContext(o: object): Promise<Page["request"]> };
  },
  baseURL: string | undefined,
  name = "Ben",
) {
  const member = await createMember(page, {
    name,
    email: `${name.toLowerCase()}@example.com`,
    password: "password123",
  });
  const request = await playwright.request.newContext({ baseURL });
  await signIn(request, member);
  return request;
}

test("the People page puts all books of one person together", async ({
  page,
}) => {
  await stopClock(page, december);
  await setupAdmin(page);
  const lena = await createContact(page, "Lena K.");
  await lend(page, "The Name of the Rose", { id: lena.id });
  await createBook(page, {
    title: "Becoming",
    borrowedFrom: { id: lena.id },
    borrowedOn: "2026-10-28",
    borrowedDueOn: "2027-01-29",
  });
  await createBook(page, {
    title: "Klara and the Sun",
    borrowedFrom: { name: "Sophie" },
    borrowedOn: "2026-10-20",
  });
  const old = await lend(page, "Momo", { id: lena.id });
  await returnLoan(page, old.id);

  await page.goto("/people");
  await expect(
    page.getByRole("heading", { name: "People", level: 1 }),
  ).toBeVisible();
  await expect(namesAway(page)).toHaveText(["Lena K.", "Sophie"]);
  const lenas = block(page, "Lena K.");
  await expect(lenas).toContainText(/You have Becoming of theirs since/);
  await expect(button(lenas, "Goes back Jan 29, 2027, Becoming")).toBeVisible();
  await expect(lenas).toContainText("Has The Name of the Rose since October 2");
  await expect(block(page, "Sophie")).toContainText(
    "You have Klara and the Sun of theirs since October 20",
  );
  await expect(away(page).getByRole("link", { name: "Momo" })).toHaveCount(0);
  await expect(
    section(page, "At home").getByRole("heading", { level: 3 }),
  ).toHaveText(["You"]);
});

test("overdue loans come first and stand out, and a loan from today says today", async ({
  page,
}) => {
  await stopClock(page, december);
  await setupAdmin(page);
  await lend(page, "Dune", { name: "Lena K." }, "2026-09-16", "2026-11-15");
  await lend(page, "Momo", { name: "Tobias" }, "2026-12-15");
  await createBook(page, {
    title: "Klara and the Sun",
    borrowedFrom: { name: "Sophie" },
    borrowedOn: "2026-12-05",
    borrowedDueOn: "2026-12-20",
  });
  await page.goto("/people");

  await expect(namesAway(page)).toHaveText(["Lena K.", "Tobias", "Sophie"]);
  await expect(away(page).getByRole("heading", { level: 2 })).toHaveText(
    /1 overdue$/,
  );
  const late = block(page, "Lena K.").getByText(
    "overdue: due November 15, 30 days ago",
  );
  await expect(late).toBeVisible();
  const color = (text: Locator) =>
    text.evaluate((element) => getComputedStyle(element).color);
  const usual = block(page, "Tobias").getByText("Has Momo since today");
  expect(await color(late)).not.toBe(await color(usual));
  await expect(
    button(block(page, "Sophie"), "Goes back December 20, Klara and the Sun"),
  ).toBeVisible();
  await expect(block(page, "Sophie").getByText(/overdue/)).toHaveCount(0);
});

test("a due date is set when lending and changed or removed later", async ({
  page,
}) => {
  await stopClock(page, december);
  await setupAdmin(page);
  await createContact(page, "Lena K.");
  await createBook(page, { title: "Dune", copy: {} });
  await page.goto("/people");
  await button(page, "Lend a book").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Search the library").fill("Dune");
  await dialog.getByRole("button", { name: /Dune/ }).click();
  await button(dialog, "Lena K.").click();
  await button(dialog, "Pick a day").click();
  await dialog.getByLabel("Back by").fill("2026-12-29");
  await button(dialog, "Lend to Lena K.").click();
  await expect(dialog).toBeHidden();
  const lenas = block(page, "Lena K.");
  await expect(lenas).toContainText("Has Dune since today");
  await expect(button(lenas, "Due back December 29, Dune")).toBeVisible();

  await button(lenas, "Due back December 29, Dune").click();
  await page.getByRole("menuitem", { name: "Remove date" }).click();
  await expect(button(lenas, "No date, Dune")).toBeVisible();
});

test("copying a reminder to ask for a lent book back", async ({
  page,
  context,
  baseURL,
}, testInfo) => {
  // Only Chromium lets a test grant clipboard access.
  test.skip(testInfo.project.name !== "desktop", "needs clipboard access");
  await context.grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: new URL(baseURL ?? "").origin,
  });
  await setupAdmin(page);
  await lend(page, "Dune", { name: "Lena K." });
  await createBook(page, {
    title: "Klara and the Sun",
    borrowedFrom: { name: "Sophie" },
    borrowedOn: "2026-10-28",
  });
  await page.goto("/people");

  await away(page)
    .getByRole("button", { name: /^More for Dune,/ })
    .click();
  await page.getByRole("menuitem", { name: "Copy reminder" }).click();
  await expect(toasts(page)).toContainText("Reminder copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "Hi Lena K., do you still have my copy of “Dune”? No rush, I'd just love it back when you're done.",
  );

  // A borrowed book is not ours to ask back.
  await page.keyboard.press("Escape");
  await away(page)
    .getByRole("button", { name: /^More for Klara and the Sun,/ })
    .click();
  await expect(
    page.getByRole("menuitem", { name: "It was someone else" }),
  ).toBeVisible();
  await expect(
    page.getByRole("menuitem", { name: "Copy reminder" }),
  ).toHaveCount(0);
});

test("without a clipboard the reminder shows, selected to copy", async ({
  page,
}) => {
  // Plain http on the LAN has no clipboard.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async () => {
          throw new Error("Not allowed");
        },
      },
    });
  });
  await setupAdmin(page);
  await lend(page, "Momo", { name: "Lena" });
  await page.goto("/people");

  await away(page)
    .getByRole("button", { name: /^More for Momo,/ })
    .click();
  await page.getByRole("menuitem", { name: "Copy reminder" }).click();
  await expect(toasts(page)).toContainText("could not be copied");
  const text = page
    .getByRole("dialog", { name: "Reminder for Lena" })
    .getByLabel("Text to send");
  await expect(text).toBeFocused();
  await expect(text).toHaveValue(
    "Hi Lena, do you still have my copy of “Momo”? No rush, I'd just love it back when you're done.",
  );
});

test("lending a book from the People page", async ({ page }) => {
  await setupAdmin(page);
  await createContact(page, "Tobias");
  await createBook(page, { title: "Stoner", wantToRead: true });
  await createBook(page, { title: "Invisible Cities", copy: {} });
  await page.goto("/people");
  await expect(page.getByText("Every book is at home.")).toBeVisible();
  const others = section(page, "Nothing of yours at the moment");
  await expect(others.getByRole("link")).toHaveText(["Tobias"]);

  await button(page, "Lend a book").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Search the library").fill("i");
  const result = dialog.getByRole("button", { name: /Invisible Cities/ });
  await expect(result).toBeVisible();
  await expect(dialog.getByRole("button", { name: /Stoner/ })).toHaveCount(0);
  await result.click();
  await button(dialog, "Tobias").click();
  await button(dialog, "Lend to Tobias").click();
  await expect(dialog).toBeHidden();
  await expect(
    block(page, "Tobias").getByRole("link", { name: "Invisible Cities" }),
  ).toBeVisible();
  await expect(others).toHaveCount(0);
});

test("a borrowed book can be given back", async ({ page }) => {
  await page.clock.install();
  await setupAdmin(page);
  await createBook(page, {
    title: "Klara and the Sun",
    borrowedFrom: { name: "Sophie" },
    borrowedOn: "2026-10-28",
  });
  await page.goto("/people");
  const sophies = block(page, "Sophie");
  await sophies
    .getByRole("button", { name: /^More for Klara and the Sun,/ })
    .click();
  await page
    .getByRole("menuitem", { name: "Returned on another day…" })
    .click();
  await expect(sophies.getByLabel("Returned on")).toBeFocused();
  await page.keyboard.press("Escape");

  await button(sophies, "Given back: Klara and the Sun").click();
  await expect(button(sophies, "Undo: Klara and the Sun")).toBeVisible();
  await page.clock.fastForward(undoTime);
  await expect(page.getByText("Every book is at home.")).toBeVisible();
  await expect(
    section(page, "Nothing of yours at the moment").getByRole("link"),
  ).toHaveText(["Sophie"]);
});

test("a returned book keeps its line, and its person the block, while Undo is on offer", async ({
  page,
}) => {
  await page.clock.install({ time: december });
  await setupAdmin(page);
  await lend(page, "Dune", { name: "Lena" }, "2026-10-03", "2026-12-01");
  await lend(page, "Momo", { name: "Tobias" }, "2026-10-02");
  await lend(page, "Stoner", { name: "Tobias" }, "2026-10-01");
  await page.goto("/people");
  const heading = away(page).getByRole("heading", { level: 2 });
  await expect(heading).toHaveAccessibleName("Books that are away 1 overdue");
  const dunes = button(away(page), "It's back: Dune");
  const place = await dunes.boundingBox();
  await bringBack(page, "Dune");
  await page.clock.fastForward(checkMark);
  const undo = button(away(page), "Undo: Dune");
  await expect.poll(() => undo.boundingBox()).toEqual(place);
  await expect(heading).toHaveAccessibleName("Books that are away");
  // Its menu would close with the line, and a dialog from it too.
  await expect(
    away(page).getByRole("button", { name: /^More for Dune,/ }),
  ).toBeDisabled();
  await expect(namesAway(page)).toHaveText(["Lena", "Tobias"]);

  // It comes back with an undo, and the line stays.
  await undo.press("Enter");
  await expect(button(away(page), "Undone: Dune")).toBeFocused();
  await page.clock.fastForward(checkMark);
  await expect(dunes).toBeFocused();
  await expect(heading).toHaveAccessibleName("Books that are away 1 overdue");

  await bringBack(page, "Dune");
  await page.clock.fastForward(checkMark);
  await page.clock.fastForward(undoTime);
  await expect(namesAway(page)).toHaveText(["Tobias"]);
  // Where the user was, the next person is now.
  await expect(
    namesAway(page).getByRole("link", { name: "Tobias" }),
  ).toBeFocused();

  await bringBack(page, "Momo");
  await page.clock.fastForward(checkMark);
  await page.clock.fastForward(undoTime);
  await expect(away(page).getByRole("link", { name: "Momo" })).toHaveCount(0);
  await expect(namesAway(page)).toHaveText(["Tobias"]);
  await expect(away(page).getByRole("link", { name: "Stoner" })).toBeFocused();
});

test("the people stay in their order when somebody's late book comes back", async ({
  page,
}) => {
  await page.clock.install({ time: december });
  await setupAdmin(page);
  // Eleven, so that the last of them is behind "Show all".
  const { id } = await createContact(page, "Lena");
  await lend(page, "Dune", { id }, "2026-10-03", "2026-12-01");
  await lend(page, "Stoner", { id }, "2026-09-01");
  await createBook(page, { title: "Momo", copy: {} });
  await createContact(page, "Tobias");
  const others = ["B", "C", "D", "E", "F", "G", "H", "I", "J", "K"];
  for (const [index, name] of others.entries()) {
    await lend(page, `Book ${name}`, { name }, `2026-10-${20 - index}`);
  }
  await page.goto("/people");
  const first = ["Lena", ...others.slice(0, 9)];
  await expect(namesAway(page)).toHaveText(first);

  await bringBack(page, "Dune");
  await page.clock.fastForward(checkMark);
  await page.clock.fastForward(undoTime);
  await expect(away(page).getByRole("link", { name: "Dune" })).toHaveCount(0);
  await expect(namesAway(page)).toHaveText(first);
  const stoner = block(page, "Lena").getByRole("link", { name: "Stoner" });
  await expect(stoner).toBeFocused();
  await expect(stoner).toBeInViewport();

  // Somebody new comes where they belong, and nobody else moves.
  await button(page, "Lend a book").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Search the library").fill("Momo");
  await dialog.getByRole("button", { name: /Momo/ }).click();
  await button(dialog, "Someone else…").click();
  await dialog.getByLabel("Find or add a person").fill("Tob");
  await button(dialog, "Tobias").first().click();
  await button(dialog, "Lend to Tobias").click();
  await expect(dialog).toBeHidden();
  await expect(namesAway(page)).toHaveText([
    "Tobias",
    "Lena",
    ...others.slice(0, 8),
  ]);
});

test("a book that is back says where its place is", async ({ page }) => {
  await page.clock.install({ time: december });
  await setupAdmin(page);
  const home = await createLocation(page, "Living room");
  const shelf = await createLocation(page, "Shelf A", home.id);
  const placed = await createBook(page, {
    title: "Dune",
    copy: { locationId: shelf.id },
  });
  await lendCopy(page, placed.copies[0]?.id ?? "", { name: "Lena" });
  await lend(page, "Momo", { name: "Tobias" }, "2026-09-01");
  await page.goto("/people");
  const back = button(away(page), "It's back: Dune");
  const place = await back.boundingBox();
  const where = block(page, "Lena")
    .getByText("Its place is Living room › Shelf A")
    .filter({ visible: true });
  await expect(where).toHaveCount(0);

  await bringBack(page, "Dune");
  await expect(where).toHaveCount(1);
  const undo = button(away(page), "Undo: Dune");
  await page.clock.fastForward(checkMark);
  await expect.poll(() => undo.boundingBox()).toEqual(place);
  await undo.press("Enter");
  await page.clock.fastForward(checkMark);
  await expect(where).toHaveCount(0);

  // A copy without a place.
  await bringBack(page, "Momo");
  await expect(away(page).getByText(/Its place/)).toHaveCount(0);
});

test("the number of overdue loans keeps its room until Undo is over", async ({
  page,
}) => {
  await setupAdmin(page);
  await setLanguage(page, "de");
  // Under the heading, in a line of its own.
  await page.setViewportSize({ width: 360, height: 800 });
  await lend(page, "Dune", { name: "Lena" }, "2026-10-03", "2026-12-01");
  await page.goto("/people");
  const back = button(page, "Ist zurück: Dune");
  const place = await back.boundingBox();
  await back.press("Enter");
  const undo = button(page, "Rückgängig: Dune");
  await expect(undo).toBeVisible();
  await expect(page.getByText("1 überfällig")).toBeHidden();
  await expect.poll(() => undo.boundingBox()).toEqual(place);
});

test("a title with brackets stands in its sentence as it is", async ({
  page,
}) => {
  await stopClock(page, december);
  await setupAdmin(page);
  const title = "I <3 Books & <2>{{date}}</2>";
  await lend(page, title, { name: "Lena" });
  await page.goto("/people");
  await expect(block(page, "Lena").getByRole("paragraph")).toHaveText(
    `Has ${title} since October 2`,
  );
  await expect(
    block(page, "Lena").getByRole("link", { name: title, exact: true }),
  ).toBeVisible();
});

test("a click on Undo that comes too late does not return the next person's book", async ({
  page,
}) => {
  await page.clock.install({ time: december });
  await setupAdmin(page);
  await lend(page, "Dune", { name: "Lena" }, "2026-10-03");
  await lend(page, "Momo", { name: "Tobias" }, "2026-10-02");
  await page.goto("/people");
  await bringBack(page, "Dune");
  await page.clock.fastForward(checkMark);
  const place = await button(away(page), "Undo: Dune").boundingBox();
  if (!place) throw new Error("Undo is not on the page");
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET") sent.push(request.method());
  });
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + undoTime);
  await expect(namesAway(page)).toHaveText(["Tobias"]);
  const next = button(away(page), "It's back: Momo");
  expect((await next.boundingBox())?.y).toBeCloseTo(place.y, 0);
  await page.mouse.click(place.x + place.width / 2, place.y + place.height / 2);
  await page.clock.resume();
  await page.clock.fastForward(500);
  expect(sent).toEqual([]);
  await next.click();
  await expect(button(away(page), "Returned: Momo")).toBeVisible();
});

test("a deleted loan leaves a slim line, and then its person goes too", async ({
  page,
}) => {
  await page.clock.install({ time: december });
  await setupAdmin(page);
  await lend(page, "Dune", { name: "Lena" }, "2026-10-03", "2026-12-01");
  await lend(page, "Momo", { name: "Tobias" });
  await page.goto("/people");
  const remove = async () => {
    await away(page)
      .getByRole("button", { name: /^More for Dune,/ })
      .click();
    await page.getByRole("menuitem", { name: "Delete this entry" }).click();
  };
  const undo = button(away(page), "Undo: Loan of “Dune” deleted");
  await remove();
  await expect(undo).toBeFocused();
  await expect(namesAway(page)).toHaveText(["Lena", "Tobias"]);
  await expect(away(page).getByText("1 overdue")).toHaveCount(0);
  await undo.click();
  await expect(away(page).getByRole("link", { name: "Dune" })).toBeVisible();
  await expect(away(page).getByText("1 overdue")).toBeVisible();

  await remove();
  await expect(undo).toBeFocused();
  // From the moment it is sent, whenever the answer comes.
  const answer = Promise.withResolvers<void>();
  await page.route("**/api/v1/loans/*", async (route) => {
    await answer.promise;
    await route.continue();
  });
  await page.clock.fastForward(10_000);
  await expect(namesAway(page)).toHaveText(["Tobias"]);
  await expect(
    namesAway(page).getByRole("link", { name: "Tobias" }),
  ).toBeFocused();
  answer.resolve();
  await expect(
    section(page, "Nothing of yours at the moment").getByRole("link"),
  ).toHaveText(["Lena"]);
});

test("after leaving the page, one message brings back all that was returned", async ({
  page,
}) => {
  await setupAdmin(page);
  await lend(page, "Dune", { name: "Lena" }, "2026-10-03");
  await lend(page, "Momo", { name: "Tobias" }, "2026-10-02");
  await createBook(page, {
    title: "Emma",
    borrowedFrom: { name: "Sophie" },
    borrowedOn: "2026-10-01",
  });
  const leave = () =>
    page.getByRole("link", { name: "Library", exact: true }).click();
  const giveBack = async () => {
    await button(away(page), "Given back: Emma").click();
    await expect(button(away(page), "Returned: Emma")).toBeVisible();
  };

  await page.goto("/people");
  await bringBack(page, "Dune");
  await leave();
  await expect(toasts(page)).toContainText("“Dune” is back");
  await button(toasts(page), "Undo").click();
  await expect(toasts(page).getByRole("listitem")).toHaveCount(0);

  await page.goBack();
  await bringBack(page, "Dune");
  await bringBack(page, "Momo");
  await leave();
  await expect(toasts(page)).toContainText("2 books are back");
  await button(toasts(page), "Undo").click();
  await expect(toasts(page).getByRole("listitem")).toHaveCount(0);
  await page.goBack();
  await expect(namesAway(page)).toHaveText(["Lena", "Tobias", "Sophie"]);

  await giveBack();
  await leave();
  await expect(toasts(page)).toContainText("“Emma” given back");
  await button(toasts(page), "Undo").click();
  await page.goBack();
  await giveBack();
  await bringBack(page, "Dune");
  await leave();
  await expect(toasts(page)).toContainText("2 books returned");
});

test("by keyboard, a return on another day leaves the focus near its row", async ({
  page,
}) => {
  await setupAdmin(page);
  await lend(page, "Dune", { name: "Lena" }, "2026-10-03");
  await lend(page, "Momo", { name: "Tobias" }, "2026-10-02");
  await page.goto("/people");
  const menu = away(page).getByRole("button", { name: /^More for Dune,/ });
  const open = async () => {
    await menu.press("Enter");
    const item = page.getByRole("menuitem", {
      name: "It came back another day",
    });
    await item.focus();
    await item.press("Enter");
    await expect(page.getByLabel("Returned on")).toBeFocused();
  };
  await open();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();

  await open();
  await page.getByLabel("Returned on").fill("2026-10-05");
  await page.keyboard.press("Enter");
  await expect(namesAway(page)).toHaveText(["Tobias"]);
  await expect(
    namesAway(page).getByRole("link", { name: "Tobias" }),
  ).toBeFocused();
});

test("two copies of one book are told apart", async ({ page }) => {
  await stopClock(page, december);
  await setupAdmin(page);
  const study = await createLocation(page, "Study");
  const lena = await createContact(page, "Lena");
  const dune = await createBook(page, {
    title: "Dune",
    copy: { locationId: study.id, format: "hardcover" },
  });
  const { copies } = await createCopy(page, dune.id, {
    locationId: study.id,
    format: "paperback",
  });
  for (const copy of copies) await lendCopy(page, copy.id, { id: lena.id });
  await lend(page, "Momo", { id: lena.id });
  await page.goto("/people");
  const lenas = block(page, "Lena");
  for (const format of ["Hardcover", "Paperback"]) {
    await expect(lenas).toContainText(`Has Dune (${format}) since October 2`);
    await expect(button(lenas, `It's back: Dune (${format})`)).toBeVisible();
    await expect(
      button(lenas, `More for Dune (${format}), lent to Lena`),
    ).toBeVisible();
  }
  await expect(lenas).toContainText("Has Momo since October 2");

  await button(lenas, "More for Dune (Paperback), lent to Lena").click();
  await page.getByRole("menuitem", { name: "Delete this entry" }).click();
  await expect(
    button(lenas, "Undo: Loan of “Dune (Paperback)” deleted"),
  ).toBeFocused();
});

test("a short sentence stands right under the name", async ({ page }) => {
  await setupAdmin(page);
  await page.setViewportSize({ width: 390, height: 800 });
  await lend(page, "Dune", { name: "Lena" });
  await page.goto("/people");
  const name = await namesAway(page).boundingBox();
  const sentence = await block(page, "Lena")
    .getByRole("paragraph")
    .boundingBox();
  const gap = (sentence?.y ?? 0) - (name?.y ?? 0) - (name?.height ?? 0);
  expect(gap).toBeLessThanOrEqual(8);
});

test("the page's head leads to lending a book and to adding one that is borrowed", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/people");
  await expect(button(page, "Lend a book")).toBeVisible();
  await page.getByRole("button", { name: "Add a book you borrowed" }).click();
  const dialog = page.getByRole("dialog", { name: "Find or add" });
  await dialog
    .getByRole("combobox", { name: "Find or add" })
    .fill("9780140328721");
  await dialog
    .getByRole("option", { name: /Fantastic Mr. Fox/ })
    .first()
    .click();
  await expect(dialog.getByRole("radio", { name: /^Borrowed/ })).toBeChecked();
  await expect(page).toHaveURL(/\/people$/);
});

test("each button names its book", async ({ page }) => {
  await setupAdmin(page);
  await lend(page, "Dune", { name: "Lena" });
  await lend(page, "Momo", { name: "Lena" });
  await page.goto("/people");
  for (const title of ["Dune", "Momo"]) {
    const back = button(away(page), `It's back: ${title}`);
    await expect(back).toHaveText(/It's back/);
    await expect(
      button(away(page), `More for ${title}, lent to Lena`),
    ).toBeVisible();
  }
});

test("nobody is missing when more loans are open than the server sends at once", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "the same in every layout");
  test.slow();
  await stopClock(page, december);
  await setupAdmin(page);
  const people = await Promise.all(
    Array.from({ length: 50 }, (_, index) =>
      createContact(page, `Person ${String(index + 1).padStart(2, "0")}`),
    ),
  );
  // Two books each, and the hundred-and-first is the one that Zoe has.
  const zoe = await createContact(page, "Zoe");
  const holders = [...people, ...people, zoe];
  for (let start = 0; start < holders.length; start += 20) {
    await Promise.all(
      holders
        .slice(start, start + 20)
        .map(({ id }, index) =>
          lend(
            page,
            `Book ${start + index + 1}`,
            { id },
            "2026-10-02",
            id === zoe.id ? "2026-12-14" : "2026-12-01",
          ),
        ),
    );
  }
  await page.goto("/people");
  await expect(away(page).getByRole("heading", { level: 2 })).toHaveText(
    /101 overdue/,
  );
  await expect(namesAway(page)).toHaveCount(10);
  await button(page, "Show all 51").click();
  await expect(namesAway(page)).toHaveCount(51);
  await expect(block(page, "Zoe")).toContainText("Has Book 101");
  await expect(button(page, "Show all 51")).toHaveCount(0);
  await expect(
    namesAway(page).nth(10).getByRole("link"),
    "the first of those that came",
  ).toBeFocused();
});

test("a member's card shows what they read, and yours comes first", async ({
  page,
  playwright,
  baseURL,
}) => {
  await setupAdmin(page);
  const books = [];
  for (const title of ["Dune", "Momo", "Stoner", "Solaris"]) {
    books.push(await createBook(page, { title, copy: {} }));
  }
  const [dune, momo, stoner, solaris] = books.map(({ id }) => id);
  const ben = await signInAs(page, playwright, baseURL, "Ben");
  const aylin = await signInAs(page, playwright, baseURL, "Aylin");
  await setStatus(ben, dune ?? "", "reading", "2026-10-01");
  await setStatus(ben, momo ?? "", "reading", "2026-10-02");
  await setStatus(ben, stoner ?? "", "reading", "2026-10-03");
  await setStatus(page.request, solaris ?? "", "reading", "2026-10-02");

  await page.goto("/people");
  const home = section(page, "At home");
  const cards = home.getByRole("listitem");
  await expect(home.getByRole("heading", { level: 3 })).toHaveText([
    "You",
    "Aylin",
    "Ben",
  ]);
  await expect(cards.nth(0)).toContainText("You are reading Solaris");
  await expect(cards.nth(1)).toContainText("Reads nothing now");
  await expect(cards.nth(2)).toContainText("Reads Stoner");
  await expect(cards.nth(2).getByRole("link")).toHaveCount(3);
  await cards.nth(2).getByRole("link", { name: "Momo" }).click();
  await expect(page).toHaveURL(new RegExp(`/books/${momo}$`));
  await ben.dispose();
  await aylin.dispose();
});

test("somebody alone at home finds only their own card, and no wishes", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/people");
  await expect(section(page, "At home").getByRole("listitem")).toHaveCount(1);
  await expect(
    page.getByText("You are not reading anything now"),
  ).toBeVisible();
  await expect(section(page, "What everyone wishes for")).toHaveCount(0);
  await expect(section(page, "Nothing of yours at the moment")).toHaveCount(0);
});

test("only admins can invite someone", async ({
  page,
  browser,
  playwright,
  baseURL,
}) => {
  await setupAdmin(page);
  const ben = await signInAs(page, playwright, baseURL);
  await page.goto("/people");
  await page.getByRole("link", { name: "Invite someone" }).click();
  await expect(page).toHaveURL(/\/settings\/household$/);

  const context = await browser.newContext({
    baseURL,
    storageState: await ben.storageState(),
  });
  const bens = await context.newPage();
  await bens.goto("/people");
  await expect(
    section(bens, "At home").getByRole("heading", { level: 3 }),
  ).toHaveText(["You", "Mara"]);
  await expect(bens.getByRole("link", { name: "Invite someone" })).toHaveCount(
    0,
  );
  await context.close();
  await ben.dispose();
});

test("your own wishes come first", async ({ page, playwright, baseURL }) => {
  await page.clock.install({ time: december });
  await setupAdmin(page);
  const dune = await createBook(page, { title: "Dune", wantToRead: true });
  await createBook(page, { title: "Momo", wantToRead: true });
  // Not a wish: it is there to read.
  const emma = await createBook(page, { title: "Emma", copy: {} });
  await setStatus(page.request, emma.id, "want");
  await page.goto("/people");
  const wishes = section(page, "What everyone wishes for");
  const names = async (expected: string[]) => {
    await expect(wishes.getByRole("link")).toHaveCount(expected.length);
    for (const [index, name] of expected.entries()) {
      await expect(wishes.getByRole("link").nth(index)).toHaveAccessibleName(
        name,
      );
    }
  };
  // Also for somebody alone at home.
  await names(["You 2 books"]);

  const ben = await signInAs(page, playwright, baseURL);
  await page.reload();
  await names(["You 2 books"]);
  await expect(wishes.getByText(/Nobody/)).toHaveCount(0);
  await setStatus(ben, dune.id, "want");
  await page.reload();
  await names(["You 2 books", "Ben 1 book"]);

  await wishes.getByRole("link", { name: "You 2 books" }).click();
  await expect(page).toHaveURL(/\/people\/home\/[^/#]+#wishes$/);
  await ben.dispose();
});

test("what the others wish for shows four covers and the number", async ({
  page,
  playwright,
  baseURL,
}) => {
  await setupAdmin(page);
  const ben = await signInAs(page, playwright, baseURL);
  const titles = ["Dune", "Momo", "Stoner", "Solaris", "Emma"];
  for (const title of titles) {
    const book = await createBook(page, { title, wantToRead: true });
    await setStatus(ben, book.id, "want");
  }
  // So many above them that the wishes are out of sight without a scroll.
  for (const title of ["A", "B", "C", "D", "E", "F", "G"]) {
    await lend(page, title, { name: `Person ${title}` });
  }
  await page.goto("/people#wishes");
  const wishes = section(page, "What everyone wishes for");
  const bens = wishes.getByRole("link", { name: "Ben 5 books" });
  // Covers without a picture show their title.
  await expect(bens.getByText(/^(Dune|Momo|Stoner|Solaris|Emma)$/)).toHaveCount(
    4,
  );
  await expect(wishes).toBeInViewport();
  await ben.dispose();
});

test("nobody at home has a wish", async ({ page }) => {
  await setupAdmin(page);
  await createMember(page);
  await page.goto("/people");
  await expect(
    section(page, "What everyone wishes for").getByText(
      "Nobody has a book on their wishlist.",
    ),
  ).toBeVisible();
});

test("a book that is being removed is left out", async ({
  page,
  playwright,
  baseURL,
}) => {
  await page.clock.install({ time: december });
  await setupAdmin(page);
  const dune = await createBook(page, { title: "Dune", copy: {} });
  const ben = await signInAs(page, playwright, baseURL);
  await setStatus(ben, dune.id, "reading", "2026-10-02");
  await page.goto("/people");
  const home = section(page, "At home");
  await expect(home.getByText("Reads Dune")).toBeVisible();
  await home.getByRole("link", { name: "Dune", exact: true }).click();
  await bookMenu(page, "Remove from library");
  await expect(toasts(page)).toContainText("Removed “Dune”");
  await page.goBack();
  await expect(page).toHaveURL(/\/people$/);
  await expect(home.getByText("Reads nothing now")).toHaveCount(1);
  await expect(home.getByText("Reads Dune")).toHaveCount(0);
  await ben.dispose();
});

test("what cannot be loaded says so in its section, and the others stay", async ({
  page,
}) => {
  await setupAdmin(page);
  await createMember(page);
  await lend(page, "Dune", { name: "Lena K." });
  await createContact(page, "Tobias");
  const current = "**/api/v1/reading/household/current";
  await page.route(current, (route) => route.fulfill({ status: 503 }));
  await page.goto("/people");

  const home = section(page, "At home");
  const retry = button(home, "Try again");
  // The request is retried a few times before it counts as failed.
  await expect(retry).toBeVisible({ timeout: 15_000 });
  await expect(block(page, "Lena K.")).toBeVisible();
  await expect(section(page, "What everyone wishes for")).toBeVisible();
  await expect(
    section(page, "Nothing of yours at the moment").getByRole("link"),
  ).toHaveText(["Tobias"]);

  await page.unroute(current);
  await retry.click();
  await expect(retry).toBeHidden();
  await expect(home.getByText("Reads nothing now")).toBeVisible();
});

test("loans that cannot be loaded are not taken for books at home", async ({
  page,
}) => {
  // Twice, every retry of a failed request is waited for.
  test.slow();
  await setupAdmin(page);
  await lend(page, "Dune", { name: "Lena K." });
  const borrowed = "**/api/v1/loans/borrowed?*";
  await page.route(borrowed, (route) => route.fulfill({ status: 503 }));
  await page.goto("/people");
  const retry = button(away(page), "Try again");
  await expect(retry).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Every book is at home.")).toHaveCount(0);
  await expect(section(page, "At home")).toBeVisible();
  await expect(section(page, "Nothing of yours at the moment")).toHaveCount(0);

  await page.unroute(borrowed);
  const answer = Promise.withResolvers<void>();
  await page.route(borrowed, async (route) => {
    await answer.promise;
    await route.continue();
  });
  await retry.click();
  await expect(retry).toHaveCount(0);
  // What could be used while it failed does not go again.
  await expect(section(page, "At home")).toBeVisible();
  answer.resolve();
  await expect(block(page, "Lena K.")).toBeVisible();

  // Nor do the loans when the server cannot be asked again.
  let asked = 0;
  await page.unroute(borrowed);
  await page.route(borrowed, (route) => {
    asked += 1;
    return route.fulfill({ status: 503 });
  });
  await away(page)
    .getByRole("button", { name: /^More for Dune,/ })
    .click();
  await page.getByRole("menuitem", { name: "It was someone else" }).waitFor();
  await page.keyboard.press("Escape");
  await button(away(page), "Add a note, Dune").click();
  await away(page).getByRole("textbox", { name: "Note" }).fill("Signed");
  await page.keyboard.press("Enter");
  await expect.poll(() => asked, { timeout: 15_000 }).toBe(4);
  await expect(block(page, "Lena K.")).toBeVisible();
  await expect(retry).toHaveCount(0);
});

test("nothing below the loans can be pressed before they are there", async ({
  page,
}) => {
  await setupAdmin(page);
  await lend(page, "Dune", { name: "Lena K." });
  const answer = Promise.withResolvers<void>();
  await page.route("**/api/v1/loans/lent?*", async (route) => {
    await answer.promise;
    await route.continue();
  });
  const members = page.waitForResponse("**/api/v1/statistics/members");
  await page.goto("/people");
  await members;
  await expect(away(page)).toBeVisible();
  await expect(section(page, "At home")).toHaveCount(0);
  answer.resolve();
  await expect(block(page, "Lena K.")).toBeVisible();
  await expect(section(page, "At home")).toBeVisible();
});

test("a page left open over midnight shows the new day", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 15, 23, 50) });
  await setupAdmin(page);
  await lend(page, "Dune", { name: "Lena" }, "2026-12-15", "2026-12-15");
  await page.goto("/people");
  await expect(block(page, "Lena")).toContainText("Has Dune since today");
  await page.clock.setSystemTime(new Date(2026, 11, 16, 8));
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await expect(block(page, "Lena")).toContainText(
    "overdue: due December 15, 1 day ago",
  );
  await expect(away(page).getByText("1 overdue")).toBeVisible();
});

test("the People page in German", async ({ page }) => {
  await stopClock(page, december);
  await setupAdmin(page);
  await setLanguage(page, "de");
  await lend(page, "Momo", { name: "Lena" }, "2026-10-18", "2026-11-30");
  await createBook(page, {
    title: "Becoming",
    borrowedFrom: { name: "Aylin" },
    borrowedOn: "2026-10-28",
    borrowedDueOn: "2027-01-29",
  });
  await page.goto("/people");
  await expect(page.getByRole("heading", { name: "Personen" })).toBeVisible();
  await expect(
    page.getByText(
      "Hat Momo seit dem 18. Oktober, überfällig: fällig war es am 30. November, vor 15 Tagen",
    ),
  ).toBeVisible();
  await expect(
    page.getByText("Hat dir Becoming am 28. Oktober geliehen"),
  ).toBeVisible();
  await expect(button(page, "Ist zurück: Momo")).toBeVisible();
  await expect(button(page, "Ist zurückgegeben: Becoming")).toBeVisible();
});

/** What sticks out of the window, or of its own box, by its text. */
const cutOff = (page: Page) =>
  page.locator("main").evaluate((main) => {
    const width = document.documentElement.clientWidth;
    const wide = [...main.querySelectorAll("a, button, p, h1, h2, h3")].filter(
      (element) => {
        if (!element.checkVisibility() || element.closest(".sr-only"))
          return false;
        const { left, right } = element.getBoundingClientRect();
        return (
          left < 0 || right > width || element.scrollWidth > element.clientWidth
        );
      },
    );
    return [
      ...wide.map((element) => element.textContent),
      ...(document.documentElement.scrollWidth > width ? ["the page"] : []),
    ];
  });

test("nothing is cut off, however long the names and narrow the window", async ({
  page,
  playwright,
  baseURL,
  isMobile,
}) => {
  await stopClock(page, december);
  await setupAdmin(page);
  const home = await createLocation(page, "Lake house");
  const long = await createBook(page, {
    title:
      "Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamte",
    copy: { locationId: home.id },
  });
  const endless = "Maximilianeleonorevonhohenzollernsigmaringen";
  await lendCopy(
    page,
    long.copies[0]?.id ?? "",
    { name: endless },
    await daysAgo(page, 400),
    await daysAgo(page, 80),
  );
  await createBook(page, {
    title: "The Left Hand of Darkness",
    borrowedFrom: { name: "Ursula K. Le Guin Jr." },
    borrowedOn: "2026-10-28",
  });
  const second = await createContact(page, `${endless} the Second`);
  const member = await signInAs(page, playwright, baseURL, endless);
  await setStatus(member, long.id, "reading", "2026-10-02");
  const wish = await createBook(page, { title: "Emma", wantToRead: true });
  await setStatus(member, wish.id, "want");

  await page.setViewportSize({ width: 320, height: 800 });
  const { items } = await (await page.request.get("/api/v1/contacts")).json();
  const lentTo = items.find(({ name }: { name: string }) => name === endless);
  const { items: members } = await (
    await page.request.get("/api/v1/statistics/members")
  ).json();
  const ofMember = members.find(
    ({ name }: { name: string }) => name === endless,
  );
  for (const [path, shown] of [
    [`/people/${lentTo.id}`, `Lend ${endless} a book`],
    [`/people/${second.id}`, `Delete ${endless} the Second`],
    [`/people/home/${ofMember.id}`, "Emma"],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole("main").getByText(shown).first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    expect(await cutOff(page), `${path} at 320 px`).toEqual([]);
  }

  const languages = isMobile
    ? ["de", "fr"]
    : ["en", "de", "fr", "es", "it", "nl"];
  for (const language of languages) {
    await setLanguage(page, language);
    for (const width of isMobile ? [320, 390] : [320, 768, 1024, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/people");
      await expect(
        page.getByRole("link", { name: `${endless} the Second` }),
      ).toBeVisible();
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      expect(await cutOff(page), `${language} at ${width} px`).toEqual([]);
    }
  }
  // The longest words with letters twice as large.
  await setLanguage(page, "de");
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/people");
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  await expect(
    page.getByRole("button", { name: /^Ist zurückgegeben/ }),
  ).toBeVisible();
  expect(await cutOff(page), "de with large letters").toEqual([]);
  await member.dispose();
});

test("a person is added by lending, renamed on the page and deleted when nothing is lent", async ({
  page,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  const loan = await lend(page, "Dune", { name: "Lena" });
  await createContact(page, "Tobias");
  await page.goto("/people");
  await block(page, "Lena").getByRole("link", { name: "Lena" }).click();

  const title = page.getByRole("heading", { level: 1 });
  await expect(title).toHaveText("Lena");
  await expect(page.getByRole("button", { name: /^Delete/ })).toHaveCount(0);
  const name = page.getByRole("textbox", { name: "Rename Lena" });
  await expect(title.getByRole("button")).toHaveAccessibleName("Rename Lena");
  await expect(title).toHaveAccessibleName("Lena");
  await title.getByRole("button").click();
  await expect(name).toHaveAttribute("maxlength", "100");
  await name.fill("   ");
  await name.press("Enter");
  await expect(page.getByText("A name cannot be empty.")).toBeVisible();
  await name.fill("Nobody");
  await name.press("Escape");
  await expect(title).toHaveText("Lena");
  await title.getByRole("button").click();
  await name.fill("tobias");
  await name.press("Enter");
  await expect(
    page.getByText("There is already someone called tobias"),
  ).toBeVisible();
  await name.fill("Lene");
  await name.press("Enter");
  await expect(
    title.getByRole("button", { name: "Rename Lene" }),
  ).toBeFocused();

  await returnLoan(page, loan.id);
  await page.goto("/people");
  await expect(away(page).getByText("Every book is at home.")).toBeVisible();
  await expect(block(page, "Lena")).toHaveCount(0);
  await expect(away(page).getByRole("link", { name: "Dune" })).toHaveCount(0);
  await page.goBack();
  await page.reload();
  const returned = section(page, "Returned");
  await expect(returned.getByRole("link", { name: "Dune" })).toBeVisible();
  await returned.getByRole("button", { name: /^More for Dune,/ }).click();
  await page.getByRole("menuitem", { name: "Delete this entry" }).click();
  await expect(button(returned, "Undo: Loan of “Dune” deleted")).toBeVisible();
  await page.clock.fastForward(10_000);
  await button(page, "Delete Lene").click();
  const lendLene = button(page, "Lend Lene a book");
  await expect(lendLene).toHaveCount(0);
  await button(page, "Undo: Lene deleted").click();
  await expect(lendLene).toBeVisible();
  await button(page, "Delete Lene").click();
  await expect(button(page, "Undo: Lene deleted")).toBeVisible();
  await page.clock.fastForward(10_000);
  await expect(page).toHaveURL(/\/people$/);
});

test("returned loans are on the person's page, in one list and on the book's page", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  const copyId = book.copies[0]?.id ?? "";
  let contactId = "";
  for (let i = 0; i < 45; i++) {
    const loan = await lendCopy(page, copyId, { name: "Lena" });
    contactId = loan.contact.id;
    await returnLoan(page, loan.id);
  }

  await page.goto("/people");
  await page.getByRole("link", { name: "Everything that came back" }).click();
  const rows = page.getByRole("main").getByRole("listitem");
  await expect(rows).toHaveCount(20);
  await page.getByRole("link", { name: "Lent to Lena" }).first().click();
  await expect(page).toHaveURL(new RegExp(`/people/${contactId}$`));
  await expect(rows.first()).toContainText("Dune");
  await expect(rows.first()).not.toContainText("Lent to");
  await expect(section(page, /^Books that are away/)).toHaveCount(0);
  await expect(rows).toHaveCount(20);
  await button(page, "Load more").click();
  await expect(rows).toHaveCount(40);
  await button(page, "Load more").click();
  await expect(rows).toHaveCount(45);
  await button(page, "Lend Lena a book").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Search the library").fill("Dune");
  await dialog.getByRole("button", { name: /Dune/ }).click();
  await expect(button(dialog, "Lend to Lena")).toBeVisible();

  await page.goto(`/books/${book.id}`);
  await expect(page.getByRole("link", { name: "Lent to Lena" })).toHaveCount(3);
  await button(page, "Show all 45").click();
  await expect(page.getByRole("link", { name: "Lent to Lena" })).toHaveCount(
    20,
  );
  await expect(
    page.getByRole("link", { name: "Lent to Lena" }).nth(3),
  ).toBeFocused();

  await page.goto("/people/nobody");
  await expect(
    page.getByRole("heading", { name: "Page not found" }),
  ).toBeVisible();
  await page.goto("/people/home/nobody");
  await expect(
    page.getByRole("heading", { name: "Page not found" }),
  ).toBeVisible();
});

test("returned loans wait for the open ones above them", async ({ page }) => {
  await setupAdmin(page);
  const back = await lend(page, "Emma", { name: "Lena" });
  await returnLoan(page, back.id);
  await lend(page, "Dune", { name: "Lena" });
  const answer = Promise.withResolvers<void>();
  await page.route("**/api/v1/loans/lent?*", async (route) => {
    await answer.promise;
    await route.continue();
  });
  const returned = page.waitForResponse("**/api/v1/loans/returned?*");
  await page.goto(`/people/${back.contact.id}`);
  await (await returned).finished();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Lena");
  await expect(section(page, "Returned")).toHaveCount(0);
  answer.resolve();
  await expect(away(page)).toBeVisible();
  await expect(section(page, "Returned")).toBeVisible();
});

test("a book's past loans say that they cannot be loaded, and leave out one being deleted", async ({
  page,
}) => {
  test.slow();
  await page.clock.install();
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  let contactId = "";
  for (let i = 0; i < 5; i++) {
    const loan = await lendCopy(page, book.copies[0]?.id ?? "", {
      name: "Lena",
    });
    contactId = loan.contact.id;
    await returnLoan(page, loan.id);
  }
  const returned = "**/api/v1/loans/returned?*";
  await page.route(returned, (route) => route.fulfill({ status: 500 }));
  await page.goto(`/books/${book.id}`);
  const retry = button(page, "Try again");
  await expect(retry).toBeVisible({ timeout: 20_000 });
  await expect(
    page.getByRole("heading", { name: "Lent before" }),
  ).toBeVisible();
  await page.unroute(returned);
  await retry.click();
  await expect(button(page, "Show all 5")).toBeVisible();

  await page.goto(`/people/${contactId}`);
  const rows = section(page, "Returned");
  await rows
    .getByRole("button", { name: /^More for Dune,/ })
    .first()
    .click();
  await page.getByRole("menuitem", { name: "Delete this entry" }).click();
  await rows.getByRole("link", { name: "Dune" }).first().click();
  await expect(button(page, "Show all 4")).toBeVisible();
});

test("the two buttons that load more say what they load", async ({ page }) => {
  test.slow();
  await setupAdmin(page);
  const lena = await createContact(page, "Lena");
  for (let i = 0; i < 21; i++) {
    await lend(page, `Lent ${i}`, { id: lena.id });
    await createBook(page, {
      title: `Borrowed ${i}`,
      borrowedFrom: { id: lena.id },
      borrowedOn: "2026-10-28",
    });
  }
  await page.goto(`/people/${lena.id}`);
  await expect(button(page, "Load more: Lent out")).toBeVisible();
  await expect(button(page, "Load more: Borrowed")).toBeVisible();
});

test("a member's finished books carry the day", async ({ page }) => {
  await stopClock(page, december);
  await setupAdmin(page);
  const book = await createBook(page, { title: "Emma", copy: {} });
  await finishBook(page.request, book.id, "2026-10-18");
  await page.goto("/people");
  await section(page, "At home").getByRole("link", { name: /You/ }).click();
  await expect(
    section(page, "Finished last").getByRole("listitem"),
  ).toContainText("October 18");
});

test("a loan that was somebody else keeps the focus in its new place", async ({
  page,
}) => {
  await setupAdmin(page);
  await lend(page, "Dune", { name: "Lena" }, "2026-10-03");
  await lend(page, "Momo", { name: "Tobias" }, "2026-10-02");
  await page.goto("/people");
  await button(page, "More for Dune, lent to Lena").click();
  await page.getByRole("menuitem", { name: "It was someone else" }).click();
  await button(page, "Tobias").click();
  await expect(button(page, "More for Dune, lent to Tobias")).toBeFocused();
});

test("two returned loans of one book and person are named apart", async ({
  page,
}) => {
  await stopClock(page, december);
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  const copyId = book.copies[0]?.id ?? "";
  let contactId = "";
  for (const day of ["2026-10-01", "2026-11-01"]) {
    const loan = await lendCopy(page, copyId, { name: "Lena" }, day);
    contactId = loan.contact.id;
    await returnLoan(page, loan.id, day);
  }
  await page.goto(`/people/${contactId}`);
  for (const day of ["Oct 1, 2026", "Nov 1, 2026"]) {
    await expect(
      button(page, `More for Dune (${day}), lent to Lena`),
    ).toBeVisible();
  }
});

test("leaving the page sends a person's new name", async ({ page }) => {
  await setupAdmin(page);
  const lena = await createContact(page, "Lena");
  await page.goto(`/people/${lena.id}`);
  await page.getByRole("heading", { level: 1 }).getByRole("button").click();
  await page.getByRole("textbox", { name: "Rename Lena" }).fill("Lene");
  await page.goto("/library");
  await expect
    .poll(async () => (await page.request.get("/api/v1/contacts")).text())
    .toContain("Lene");
});
