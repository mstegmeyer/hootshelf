import type { Locator, Page } from "@playwright/test";
import { createBook, createLocation } from "../catalogue.ts";
import {
  createMember,
  december,
  expect,
  setupAdmin,
  stopClock,
  test,
} from "../fixtures.ts";
import { createContact, daysAgo, lendCopy, returnLoan } from "../loans.ts";
import { addProgress, setStatus, signIn, today } from "../reading.ts";
import { toasts } from "../toast.ts";

const section = (page: Page, name: RegExp) =>
  page.getByRole("region", { name });

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole("button", { name, exact: true });

/** The titles in one of the server's lists of loans. */
async function titlesOn(page: Page, list: "lent" | "borrowed" | "returned") {
  const res = await page.request.get(`/api/v1/loans/${list}`);
  expect(res.status()).toBe(200);
  const { items } = await res.json();
  return items.map((loan: { book: { title: string } }) => loan.book.title);
}

/** Lends each book to Lena K., the last one first in the list, and opens the page. */
async function openLoans(page: Page, ...titles: string[]) {
  await setupAdmin(page);
  const lena = await createContact(page, "Lena K.");
  const copyIds: string[] = [];
  const loanIds: string[] = [];
  for (const [index, title] of titles.entries()) {
    const book = await createBook(page, { title, copy: {} });
    const copyId = book.copies[0]?.id ?? "";
    const day = `2026-10-0${index + 1}`;
    const loan = await lendCopy(page, copyId, { id: lena.id }, day);
    copyIds.push(copyId);
    loanIds.push(loan.id);
  }
  await page.goto("/people");
  return { lent: section(page, /^Books that are away/), copyIds, loanIds };
}

/** From the answer to the end of the check mark, when "Undo" shows. */
const checkMark = 1_500;
const undoTime = 6_000;

test("lending a copy from the book page shows it as lent in the library", async ({
  page,
  isMobile,
}) => {
  await setupAdmin(page);
  await createContact(page, "Sophie");
  const book = await createBook(page, {
    title: "Dune",
    authors: ["Frank Herbert"],
    copy: { format: "paperback" },
  });
  await page.goto(`/books/${book.id}`);

  const copies = page.getByRole("region", { name: "Copies and files" });
  await copies.getByRole("button", { name: "Lend", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: /^Lend / });
  // Not among the faces: found, or added, through the field.
  await button(dialog, "Someone else…").click();
  const name = dialog.getByLabel("Find or add a person");
  await name.fill("sop");
  await expect(button(dialog, "Sophie")).toHaveCount(2);
  await name.fill("Lena K.");
  await button(dialog, "Add a note").click();
  await dialog.getByLabel("Note (optional)").fill("Take care");
  await button(dialog, "Lend to Lena K.").click();
  await expect(dialog).toBeHidden();
  await expect(button(copies, "Undo")).toBeFocused();
  await expect(
    copies
      .getByRole("img", { name: /Lent to Lena K\. since/ })
      .filter({ visible: true }),
  ).toBeVisible();

  await page.goto("/library");
  await expect(
    page.getByRole("link", {
      name: isMobile ? /^Lent out Dune/ : /Dune.*Lent to Lena K\./,
    }),
  ).toBeVisible();
});

test("the lend dialog tells who is reading or wants the book", async ({
  page,
  playwright,
  baseURL,
}) => {
  await setupAdmin(page);
  const dune = await createBook(page, {
    title: "Dune",
    pageCount: 600,
    copy: {},
  });
  const momo = await createBook(page, { title: "Momo", copy: {} });
  await setStatus(page.request, dune.id, "reading");
  await addProgress(page.request, dune.id, today(), 450);
  const member = await createMember(page);
  const ben = await playwright.request.newContext({ baseURL });
  await signIn(ben, member);
  await setStatus(ben, dune.id, "want");
  await ben.dispose();

  await page.goto(`/books/${dune.id}`);
  await page
    .getByRole("region", { name: "Copies and files" })
    .getByRole("button", { name: "Lend", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: /^Lend / });
  await expect(
    dialog.getByText("You're reading this (page 450). Ben wants to read this."),
  ).toBeVisible();

  await page.goto(`/books/${momo.id}`);
  await page
    .getByRole("region", { name: "Copies and files" })
    .getByRole("button", { name: "Lend", exact: true })
    .click();
  const quiet = page.getByRole("dialog", { name: /^Lend / });
  await expect(quiet).toContainText("Momo");
  await expect(quiet.getByText(/reading this|wants to read/)).toHaveCount(0);
});

test("a loan returned the day it was lent shows one date and Same day", async ({
  page,
}) => {
  await setupAdmin(page);
  const lena = await createContact(page, "Lena K.");
  const momo = await createBook(page, { title: "Momo", copy: {} });
  const today = await daysAgo(page, 0);
  const loan = await lendCopy(
    page,
    momo.copies[0]?.id ?? "",
    { id: lena.id },
    today,
  );
  await returnLoan(page, loan.id, today);

  await page.goto("/people/returned");
  const returned = page.getByRole("main");
  await expect(returned.getByRole("link", { name: "Momo" })).toBeVisible();
  await expect(
    returned.getByText("Same day").filter({ visible: true }),
  ).toHaveCount(1);
  await expect(returned.getByText("0 days")).toHaveCount(0);
});

test("marking a lent copy returned from the book page", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await lendCopy(page, book.copies[0]?.id ?? "", { name: "Lena K." });
  await page.goto(`/books/${book.id}`);

  const copies = page.getByRole("region", { name: "Copies and files" });
  await button(copies, "Mark returned: Dune").click();
  await expect(button(copies, "Returned: Dune")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(copies.getByText("On the shelf")).toBeAttached();
  await expect(button(copies, "Undo: Dune")).toBeVisible();

  await page.goto("/people/returned");
  const returned = page.getByRole("main");
  await expect(returned.getByRole("link", { name: "Dune" })).toBeVisible();
});

test("on the book page Lend takes the place of Undo, and its focus", async ({
  page,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await lendCopy(page, book.copies[0]?.id ?? "", { name: "Lena K." });
  await page.goto(`/books/${book.id}`);
  const copies = page.getByRole("region", { name: "Copies and files" });
  await button(copies, "Mark returned: Dune").press("Enter");
  await expect(button(copies, "Returned: Dune")).toBeFocused();
  await page.clock.fastForward(checkMark);
  await expect(button(copies, "Undo: Dune")).toBeFocused();
  await page.clock.fastForward(undoTime);
  await expect(button(copies, "Lend")).toBeFocused();
  await expect(toasts(page).getByRole("listitem")).toHaveCount(0);
});

test("a double click returns once", async ({ page }) => {
  const { lent } = await openLoans(page, "Dune");
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET") sent.push(request.method());
  });
  await button(lent, "It's back: Dune").dblclick();
  await expect(button(lent, "Undo: Dune")).toBeVisible();
  expect(await titlesOn(page, "returned")).toEqual(["Dune"]);
  expect(sent).toEqual(["POST"]);
});

/** Lets the next request to `url` fail as without a connection. */
const failOnce = (page: Page, url: string) =>
  page.route(url, (route) => route.abort(), { times: 1 });

test("an undo that failed says why and can be tried again", async ({
  page,
}) => {
  const { lent } = await openLoans(page, "Dune");
  await button(lent, "It's back: Dune").press("Enter");
  await expect(button(lent, "Undo: Dune")).toBeVisible();
  await failOnce(page, "**/api/v1/loans/*");
  await button(lent, "Undo: Dune").press("Enter");
  await expect(lent.getByRole("alert")).toHaveText(
    "The server cannot be reached.",
  );
  await expect(button(lent, "Try again: Dune")).toBeFocused();

  await button(lent, "Try again: Dune").press("Enter");
  await expect(button(lent, "Undone: Dune")).toBeVisible();
  await expect(lent.getByRole("alert")).toHaveCount(0);
  expect(await titlesOn(page, "lent")).toEqual(["Dune"]);
});

test("an undo that can never work says why at the bottom and ends", async ({
  page,
}) => {
  await page.clock.install();
  const { lent, copyIds, loanIds } = await openLoans(page, "Dune", "Momo");
  const tryAgain = page.getByRole("button", { name: /^Try again/ });
  await button(lent, "It's back: Momo").press("Enter");
  await expect(button(lent, "Returned: Momo")).toBeVisible();
  await page.request.delete(`/api/v1/loans/${loanIds[1]}`);
  await page.clock.fastForward(checkMark);
  await button(lent, "Undo: Momo").press("Enter");
  await expect(toasts(page)).toContainText("This loan no longer exists.");
  await expect(page.getByRole("link", { name: "Momo" })).toHaveCount(0);
  await expect(tryAgain).toHaveCount(0);
  await expect(lent.getByRole("link", { name: "Dune" })).toBeFocused();

  await page.goto("/people");
  await lent.getByRole("link", { name: "Dune" }).click();
  const copies = page.getByRole("region", { name: "Copies and files" });
  await button(copies, "Mark returned: Dune").click();
  await expect(button(copies, "Returned: Dune")).toBeVisible();
  await lendCopy(page, copyIds[0] ?? "", { name: "Tobias" });
  await page.clock.fastForward(checkMark);
  await button(copies, "Undo: Dune").click();
  await expect(toasts(page)).toContainText("This copy is already lent out.");
  await expect(copies.getByText(/^Tobias/).first()).toBeAttached();
  await expect(button(copies, "Mark returned: Dune")).toBeVisible();
  await expect(tryAgain).toHaveCount(0);
});

test("an undo tells when the copy was removed meanwhile", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  const added = await page.request.post(`/api/v1/books/${book.id}/copies`, {
    data: {},
  });
  expect(added.status()).toBe(201);
  await lendCopy(page, book.copies[0]?.id ?? "", { name: "Lena K." });
  await page.goto(`/books/${book.id}`);
  const copies = page.getByRole("region", { name: "Copies and files" });
  const row = copies
    .getByRole("listitem")
    .filter({ has: page.getByRole("button", { name: /: Dune$/ }) });
  await button(copies, "Mark returned: Dune").click();
  await row.getByRole("button", { name: /^More for/ }).click();
  await page.getByRole("menuitem", { name: "Remove this copy" }).click();
  await expect(copies.getByText("Copy removed")).toBeVisible();
  await page.request.delete(
    `/api/v1/books/${book.id}/copies/${book.copies[0]?.id}`,
  );
  await button(toasts(page), "Undo").click();
  await expect(toasts(page)).toContainText(
    "This copy is no longer in the library.",
  );
  await expect(button(toasts(page), "Try again")).toHaveCount(0);
});

test("a failed return is forgotten once the book is back", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await lendCopy(page, book.copies[0]?.id ?? "", { name: "Lena K." });
  await page.goto(`/books/${book.id}`);
  const copies = page.getByRole("region", { name: "Copies and files" });
  await failOnce(page, "**/api/v1/loans/*/return");
  await button(copies, "Mark returned: Dune").click();
  await expect(copies.getByRole("alert")).toHaveText(
    "The server cannot be reached.",
  );
  await copies.getByRole("button", { name: /^More for/ }).click();
  await page
    .getByRole("menuitem", { name: "It came back another day" })
    .click();
  await copies.getByLabel("Returned on").fill("2026-11-02");
  await copies.getByLabel("Returned on").press("Enter");
  await expect(button(copies, "Lend")).toBeVisible();
  await expect(copies.getByRole("alert")).toHaveCount(0);

  await button(copies, "Lend").click();
  const dialog = page.getByRole("dialog");
  await button(dialog, "Lena K.").click();
  await button(dialog, "Lend to Lena K.").click();
  await expect(button(copies, "Undo")).toBeVisible();
  await expect(copies.getByRole("alert")).toHaveCount(0);
});

test("a return that somebody else has recorded stays as it is", async ({
  page,
}) => {
  await page.clock.install();
  const { lent, loanIds } = await openLoans(page, "Dune", "Momo");
  await expect(button(lent, "It's back: Dune")).toBeVisible();
  await returnLoan(page, loanIds[0] ?? "", "2026-11-01");
  await button(lent, "It's back: Dune").click();
  await expect(button(lent, "Returned: Dune")).toBeVisible();
  await page.clock.fastForward(checkMark);
  await expect(lent.getByRole("link", { name: "Dune" })).toHaveCount(0);
  await page.goto("/people/returned");
  await expect(page.getByRole("main").getByText(/Nov 1, 2026/)).toHaveCount(1);
  await page.goto("/people");

  // The book page finds no loan at all by then.
  await lent.getByRole("link", { name: "Momo" }).click();
  const copies = page.getByRole("region", { name: "Copies and files" });
  await expect(button(copies, "Mark returned: Momo")).toBeVisible();
  await returnLoan(page, loanIds[1] ?? "", "2026-11-02");
  await button(copies, "Mark returned: Momo").click();
  await expect(button(copies, "Returned: Momo")).toBeVisible();
  await expect(copies.getByText("On the shelf")).toBeAttached();
  await expect(copies.getByRole("alert")).toHaveCount(0);
  await page.clock.fastForward(checkMark);
  await expect(button(copies, "Lend")).toBeVisible();
  await expect(toasts(page).getByRole("listitem")).toHaveCount(0);
});

test("a row above the one that went takes a click at once", async ({
  page,
}) => {
  await page.clock.install();
  const { lent } = await openLoans(page, "Dune", "Momo", "Stoner");
  const refreshed = page.waitForResponse("**/api/v1/loans/lent?*");
  await button(lent, "It's back: Momo").click();
  await expect(button(lent, "Returned: Momo")).toBeVisible();
  await (await refreshed).finished();
  await page.clock.fastForward(checkMark);
  await expect(button(lent, "Undo: Momo")).toBeVisible();
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + undoTime);
  await expect(lent.getByRole("link", { name: "Momo" })).toHaveCount(0);
  const above = await button(lent, "It's back: Stoner").boundingBox();
  if (!above) throw new Error("Stoner is not on the page");
  await page.mouse.click(above.x + above.width / 2, above.y + above.height / 2);
  await expect.poll(() => titlesOn(page, "lent")).toEqual(["Dune"]);
});

test("a refused return says why beside its button", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  const tomorrow = await daysAgo(page, -1);
  await lendCopy(page, book.copies[0]?.id ?? "", { name: "Lena K." }, tomorrow);
  await page.goto(`/books/${book.id}`);
  const copies = page.getByRole("region", { name: "Copies and files" });
  await button(copies, "Mark returned: Dune").click();
  await expect(copies.getByRole("alert")).toHaveText(
    "A loan cannot end before it starts.",
  );
  await expect(button(copies, "Try again: Dune")).toBeVisible();
});

test("a returned book can be taken back from the next page", async ({
  page,
}) => {
  const { lent, copyIds } = await openLoans(page, "Dune");
  const returnAndLeave = async () => {
    await page.getByRole("link", { name: "People", exact: true }).click();
    await button(lent, "It's back: Dune").click();
    await expect(button(lent, "Returned: Dune")).toBeVisible();
    await page.getByRole("link", { name: "Library", exact: true }).click();
    await expect(page).toHaveURL(/\/library$/);
    await expect(toasts(page)).toContainText("“Dune” is back");
  };
  await returnAndLeave();
  await failOnce(page, "**/api/v1/loans/*");
  await button(toasts(page), "Undo").click();
  await expect(toasts(page)).toContainText("The server cannot be reached.");
  await button(toasts(page), "Try again").click();
  await expect(toasts(page).getByRole("listitem")).toHaveCount(0);
  await expect.poll(() => titlesOn(page, "lent")).toEqual(["Dune"]);

  await returnAndLeave();
  await lendCopy(page, copyIds[0] ?? "", { name: "Tobias" });
  await button(toasts(page), "Undo").click();
  await expect(toasts(page)).toContainText("This copy is already lent out.");
  await expect(button(toasts(page), "Try again")).toHaveCount(0);
});

test("the message with Undo goes when its ring has run out", async ({
  page,
}) => {
  await page.clock.install();
  const { lent } = await openLoans(page, "Dune");
  await button(lent, "It's back: Dune").click();
  await expect(button(lent, "Returned: Dune")).toBeVisible();
  await page.getByRole("link", { name: "Library", exact: true }).click();
  const undo = button(toasts(page), "Undo");
  await undo.focus();
  await page.clock.fastForward(undoTime - 500);
  await expect(undo).toBeFocused();
  await page.clock.fastForward(500);
  await expect(undo).toHaveCount(0);
  // Not at the top of the page: Tab goes on from where the message was.
  await expect(toasts(page).getByRole("list")).toBeFocused();
  expect(await titlesOn(page, "returned")).toEqual(["Dune"]);
});

test("another day is in the menu", async ({ page }) => {
  const { lent } = await openLoans(page, "Dune", "Momo");
  const openDay = async (menu: Locator) => {
    await menu.click();
    await page
      .getByRole("menuitem", { name: "It came back another day" })
      .click();
    await expect(page.getByLabel("Returned on")).toBeFocused();
  };
  const momo = lent.getByRole("button", { name: /^More for Momo,/ });
  await openDay(momo);
  // Leaving it empty marks nothing.
  await page.keyboard.press("Escape");
  await expect(momo).toBeFocused();

  await openDay(lent.getByRole("button", { name: /^More for Dune,/ }));
  await page.getByLabel("Returned on").fill("2026-11-01");
  await page.getByLabel("Returned on").press("Enter");
  await expect(toasts(page)).toContainText("“Dune” is back");
  await page.getByRole("link", { name: "Everything that came back" }).click();
  const returned = page.getByRole("main");
  await expect(returned.getByRole("link", { name: "Dune" })).toBeVisible();
  await expect(returned.getByText(/Nov 1, 2026/)).toHaveCount(1);
  await page.goBack();
  await lent.getByRole("link", { name: "Momo" }).click();
  const copies = page.getByRole("region", { name: "Copies and files" });
  await openDay(copies.getByRole("button", { name: /^More for/ }));
  await copies.getByLabel("Returned on").fill("2026-11-02");
  await copies.getByLabel("Returned on").press("Enter");
  await expect(copies.getByText("On the shelf")).toBeAttached();
  await expect(button(copies, "Lend")).toBeVisible();
  const res = await page.request.get("/api/v1/loans/returned");
  expect((await res.json()).items).toMatchObject([
    { book: { title: "Momo" }, endedOn: "2026-11-02" },
    { book: { title: "Dune" }, endedOn: "2026-11-01" },
  ]);
});

test("editing a loan keeps what someone else corrected meanwhile", async ({
  page,
}) => {
  await stopClock(page, december);
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  const loan = await lendCopy(page, book.copies[0]?.id ?? "", { name: "Lena" });
  await page.goto("/people");
  await button(page, "Add a note, Dune").waitFor();

  await page.request.patch(`/api/v1/loans/${loan.id}`, {
    data: { note: "Signed" },
  });
  const sent: unknown[] = [];
  page.on("request", (request) => {
    if (request.method() === "PATCH") sent.push(request.postDataJSON());
  });
  await button(page, "No date, Dune").click();
  await page.getByRole("menuitem", { name: "2 weeks" }).click();
  await expect(button(page, "Due back December 29, Dune")).toBeVisible();
  expect(sent).toEqual([{ dueOn: "2026-12-29" }]);
  await expect(button(page, "Signed, Note, Dune")).toBeVisible();

  await button(page, "Signed, Note, Dune").click();
  await page.getByRole("textbox", { name: "Note" }).fill("Lost");
  await page.keyboard.press("Escape");
  await expect(button(page, "Signed, Note, Dune")).toBeFocused();
  expect(sent).toHaveLength(1);
});

test("a due day before the start is refused and the field stays", async ({
  page,
}) => {
  await stopClock(page, december);
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await lendCopy(page, book.copies[0]?.id ?? "", { name: "Lena" });
  await page.goto("/people");
  await button(page, "No date, Dune").click();
  await page.getByRole("menuitem", { name: "Another day" }).click();
  const field = page.getByLabel("Back by");
  await expect(field).toBeFocused();
  await field.fill("2026-01-01");
  await field.press("Enter");
  await expect(
    page.getByText("A loan cannot be due before it starts."),
  ).toBeVisible();
  await expect(field).toBeVisible();
});

test("the person and the first day of a loan are changed in its row", async ({
  page,
}) => {
  await stopClock(page, december);
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await lendCopy(page, book.copies[0]?.id ?? "", { name: "Lena" });
  await page.goto("/people");
  const more = button(page, "More for Dune, lent to Lena");
  await more.click();
  await page.getByRole("menuitem", { name: /^Since / }).click();
  const since = page.getByLabel("Started on");
  await expect(since).toBeFocused();
  await since.fill("2026-12-01");
  await since.press("Enter");
  await expect(more).toBeFocused();
  await expect(page.getByText("Has Dune since December 1")).toBeVisible();

  await more.click();
  await page.getByRole("menuitem", { name: "It was someone else" }).click();
  await expect(button(page, "Lena")).toBeFocused();
  await button(page, "Someone else…").click();
  await page.getByLabel("Find or add a person").fill("Tom");
  await page.keyboard.press("Enter");
  await expect(button(page, "More for Dune, lent to Tom")).toBeVisible();
});

test("an overdue loan has the reminder in its row, another in its menu", async ({
  page,
}) => {
  await stopClock(page, december);
  await setupAdmin(page);
  const dune = await createBook(page, { title: "Dune", copy: {} });
  const momo = await createBook(page, { title: "Momo", copy: {} });
  await lendCopy(
    page,
    dune.copies[0]?.id ?? "",
    { name: "Lena" },
    "2026-11-01",
    "2026-12-01",
  );
  await lendCopy(page, momo.copies[0]?.id ?? "", { name: "Tom" });
  await page.goto("/people");

  await expect(button(page, "Remind Lena, Dune")).toBeVisible();
  await button(page, "More for Dune, lent to Lena").click();
  await expect(page.getByRole("menuitem", { name: /^Since/ })).toBeVisible();
  await expect(
    page.getByRole("menuitem", { name: "Copy reminder" }),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(button(page, "Remind Tom, Momo")).toHaveCount(0);
  await button(page, "More for Momo, lent to Tom").click();
  await expect(
    page.getByRole("menuitem", { name: "Copy reminder" }),
  ).toBeVisible();
});

test("a book that came back another day, and one returned entry", async ({
  page,
}) => {
  await stopClock(page, december);
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await lendCopy(
    page,
    book.copies[0]?.id ?? "",
    { name: "Lena" },
    "2026-12-01",
  );
  await page.goto("/people");
  await button(page, "More for Dune, lent to Lena").click();
  await page
    .getByRole("menuitem", { name: "It came back another day" })
    .click();
  const day = page.getByLabel("Returned on");
  await expect(day).toBeFocused();
  await day.fill("2026-12-10");
  await day.press("Enter");
  await expect(toasts(page)).toContainText("“Dune” is back");
  await expect(
    toasts(page).getByRole("button", { name: "Undo" }),
  ).toBeVisible();

  await page.goto("/people/returned");
  await button(page, "More for Dune, lent to Lena").click();
  await page
    .getByRole("menuitem", { name: "It came back another day" })
    .click();
  await page.getByLabel("Returned on").fill("2026-12-14");
  await page.keyboard.press("Enter");
  await expect
    .poll(async () => {
      const res = await page.request.get("/api/v1/loans/returned");
      return (await res.json()).items[0].endedOn;
    })
    .toBe("2026-12-14");
});

test("a lent copy's row opens its loan on the book page", async ({ page }) => {
  await stopClock(page, december);
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await lendCopy(page, book.copies[0]?.id ?? "", { name: "Lena" });
  await page.goto(`/books/${book.id}`);
  await expect(button(page, "Add a note, Dune")).toHaveCount(0);
  await page.getByRole("button", { name: /Lent to Lena/ }).click();
  await button(page, "Add a note, Dune").click();
  await page.getByRole("textbox", { name: "Note" }).fill("Signed");
  await page.keyboard.press("Enter");
  await expect(button(page, "Signed, Note, Dune")).toBeFocused();
});

test("somebody who is being deleted is not offered", async ({ page }) => {
  await page.clock.install();
  await openLoans(page, "Dune");
  const tobias = await createContact(page, "Tobias");
  await createBook(page, { title: "Momo", copy: {} });
  await page.goto(`/people/${tobias.id}`);
  await button(page, "Delete Tobias").click();
  await expect(button(page, "Undo: Tobias deleted")).toBeVisible();
  await page.getByRole("link", { name: "People", exact: true }).click();

  await button(page, "Lend a book").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Search the library").fill("Momo");
  await dialog.getByRole("button", { name: /Momo/ }).click();
  await expect(button(dialog, "Lena K.")).toBeVisible();
  await expect(button(dialog, "Tobias")).toHaveCount(0);
  await button(dialog, "Someone else…").click();
  await dialog.getByLabel("Find or add a person").fill("Tob");
  await expect(button(dialog, "Tobias")).toHaveCount(0);
});

test("somebody with loans, also returned ones, is not deleted", async ({
  page,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  const dune = await createBook(page, { title: "Dune", copy: {} });
  const lena = await lendCopy(page, dune.copies[0]?.id ?? "", {
    name: "Lena K.",
  });
  const momo = await createBook(page, { title: "Momo", copy: {} });
  const copyId = momo.copies[0]?.id ?? "";
  const old = await lendCopy(page, copyId, { name: "Sophie" });
  await returnLoan(page, old.id);
  const tobias = await createContact(page, "Tobias");

  for (const id of [lena.contact.id, old.contact.id]) {
    await page.goto(`/people/${id}`);
    await expect(page.getByRole("link", { name: /Dune|Momo/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Delete/ })).toHaveCount(0);
  }

  // What the page does not know yet is told once the server has refused.
  await page.goto(`/people/${tobias.id}`);
  await button(page, "Delete Tobias").click();
  await expect(button(page, "Undo: Tobias deleted")).toBeVisible();
  await lendCopy(page, copyId, { id: tobias.id });
  await page.clock.fastForward(10_000);
  await expect(toasts(page)).toContainText(
    "Tobias could not be deleted. There are still loans with this person, open or returned.",
  );
  await expect(
    page.getByRole("heading", { level: 1, name: "Tobias" }),
  ).toBeVisible();
});

test("the button for a return fits on the phone, in German and with large text", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "the narrow layout");
  await page.addInitScript(() => localStorage.setItem("language", "de"));
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Die unendliche Geschichte",
    copy: { format: "hardcover" },
  });
  await lendCopy(page, book.copies[0]?.id ?? "", { name: "Lena K." });

  for (const path of ["/people", `/books/${book.id}`]) {
    for (const size of ["100%", "200%"]) {
      await page.goto(path);
      const back = button(
        page,
        path === "/people"
          ? "Ist zurück: Die unendliche Geschichte"
          : "Als zurückgegeben markieren: Die unendliche Geschichte",
      );
      // A book's page has one in its head and one at the copy.
      await expect(back).toHaveCount(path === "/people" ? 1 : 2);
      await page.evaluate((size) => {
        document.documentElement.style.fontSize = size;
      }, size);
      for (const each of await back.all()) {
        await expect(each).toBeVisible();
        expect(
          await each.evaluate((el) => {
            const { left, right } = el.getBoundingClientRect();
            // On the People page the buttons take the room under the avatar of
            // the person's block, beyond their own line.
            const line = el.closest("li");
            const row = (
              line?.parentElement?.closest("li") ??
              line ??
              document.body
            ).getBoundingClientRect();
            return {
              isCut:
                el.scrollWidth > el.clientWidth ||
                el.scrollHeight > el.clientHeight,
              isOutside: left < row.left || right > row.right,
            };
          }),
          `${path} at ${size}`,
        ).toEqual({ isCut: false, isOutside: false });
      }
      const title = page
        .getByRole("link", { name: "Die unendliche Geschichte" })
        .filter({ visible: true });
      if (path === "/people" && size === "100%") {
        expect(
          await title.evaluate((el) => el.scrollWidth <= el.clientWidth),
        ).toBe(true);
      }
    }
  }
});

const lentCopies = async (page: Page) => {
  const res = await page.request.get("/api/v1/loans/lent");
  expect(res.status()).toBe(200);
  return (await res.json()).items;
};

test("two presses lend a book for four weeks, and Undo takes it back", async ({
  page,
}) => {
  const now = await stopClock(page);
  await setupAdmin(page);
  await createContact(page, "Lena K.");
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  const copies = page.getByRole("region", { name: "Copies and files" });
  await button(copies, "Lend").click();
  const dialog = page.getByRole("dialog", { name: "Lend Dune" });
  // Not blocked without a face: it says what is missing and goes there.
  await button(dialog, "Lend it").click();
  await expect(button(dialog, "Lena K.")).toBeFocused();
  await expect(button(dialog, "Choose who gets it")).toBeVisible();
  await button(dialog, "Lena K.").click();
  await button(dialog, "Lend to Lena K.").click();
  await expect(dialog).toBeHidden();
  const [loan] = await lentCopies(page);
  const due = new Date(now);
  due.setDate(due.getDate() + 28);
  expect(loan.startedOn).toBe(today(now));
  expect(loan.dueOn).toBe(today(due));

  await expect(button(copies, "Undo")).toBeFocused();
  await button(copies, "Undo").press("Enter");
  await expect.poll(() => lentCopies(page)).toEqual([]);
  await expect(button(copies, "Lend")).toBeFocused();
});

test("Undo leaves a loan that somebody has changed since", async ({ page }) => {
  await setupAdmin(page);
  await createContact(page, "Lena K.");
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  const copies = page.getByRole("region", { name: "Copies and files" });
  await button(copies, "Lend").click();
  const dialog = page.getByRole("dialog", { name: "Lend Dune" });
  await button(dialog, "Lena K.").click();
  await button(dialog, "Lend to Lena K.").click();
  await expect(button(copies, "Undo")).toBeVisible();
  const [loan] = await lentCopies(page);
  const res = await page.request.patch(`/api/v1/loans/${loan.id}`, {
    data: { note: "For the holidays" },
  });
  expect(res.status()).toBe(200);
  await button(copies, "Undo").click();
  await expect(toasts(page)).toContainText("changed");
  expect(await lentCopies(page)).toHaveLength(1);
});

test("the copy that is chosen is lent", async ({ page }) => {
  await setupAdmin(page);
  await createContact(page, "Lena K.");
  const study = await createLocation(page, "Study");
  const book = await createBook(page, { title: "Dune", copy: {} });
  const added = await page.request.post(`/api/v1/books/${book.id}/copies`, {
    data: { locationId: study.id },
  });
  expect(added.status()).toBe(201);
  await page.goto(`/books/${book.id}`);
  await page
    .getByRole("region", { name: "Copies and files" })
    .getByRole("button", { name: "Lend", exact: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog", { name: "Lend Dune" });
  await dialog.getByRole("button", { name: /Study/ }).click();
  await expect(dialog).toContainText("Its place on Study is kept");
  await button(dialog, "Lena K.").click();
  await button(dialog, "Lend to Lena K.").click();
  await expect(dialog).toBeHidden();
  const [loan] = await lentCopies(page);
  const lentBook = await page.request.get(`/api/v1/books/${book.id}`);
  const { copies } = await lentBook.json();
  const lent = copies.find((copy: { loan: unknown }) => copy.loan);
  expect(lent.location.id).toBe(study.id);
  expect(loan.book.id).toBe(book.id);
});

test("a book lent a moment ago is refused and the window stays", async ({
  page,
}) => {
  await setupAdmin(page);
  await createContact(page, "Lena K.");
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  await page
    .getByRole("region", { name: "Copies and files" })
    .getByRole("button", { name: "Lend", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "Lend Dune" });
  await button(dialog, "Lena K.").click();
  await lendCopy(page, book.copies[0]?.id ?? "", { name: "Jay" });
  await button(dialog, "Lend to Lena K.").click();
  await expect(dialog.getByRole("alert")).toHaveText(
    "It was lent to Jay a moment ago.",
  );
  await expect(button(dialog, "Lena K.")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("another book leads back with what was searched", async ({ page }) => {
  await setupAdmin(page);
  await createContact(page, "Lena K.");
  await createBook(page, { title: "Dune", copy: {} });
  await page.goto("/people");
  await button(page, "Lend a book").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Which book?");
  await dialog.getByLabel("Search the library").fill("Du");
  await dialog.getByRole("button", { name: /Dune/ }).click();
  await button(dialog, "Choose another book").click();
  await expect(dialog.getByLabel("Search the library")).toHaveValue("Du");
});

async function addCopy(page: Page, bookId: string, locationId?: string) {
  const res = await page.request.post(`/api/v1/books/${bookId}/copies`, {
    data: { locationId },
  });
  expect(res.status()).toBe(201);
}

/** Opens the window for `title` from the People page and chooses Lena K. */
async function chooseFromPeople(page: Page, title: string) {
  await button(page, "Lend a book").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: title }).click();
  await button(dialog, "Lena K.").click();
  return dialog;
}

async function openToLend(page: Page) {
  await setupAdmin(page);
  await createContact(page, "Lena K.");
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto("/people");
  return book;
}

test("the window keeps to its copy once the book is lent", async ({ page }) => {
  await openToLend(page);
  const dialog = await chooseFromPeople(page, "Dune");
  await button(dialog, "Lend to Lena K.").click();
  await expect(button(dialog, "Lena K. has it")).toBeVisible();
  await expect
    .poll(() => dialog.getByText("This book has no copy to lend.").count(), {
      timeout: 1000,
    })
    .toBe(0);
  await expect(button(dialog, "Lena K. has it")).toBeVisible();
});

test("a copy lent elsewhere meanwhile is said, not swapped", async ({
  page,
}) => {
  await stopClock(page);
  const book = await openToLend(page);
  await addCopy(page, book.id, (await createLocation(page, "Study")).id);
  const dialog = await chooseFromPeople(page, "Dune");
  await expect(
    dialog.getByRole("button", { name: "Copy", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await lendCopy(page, book.copies[0]?.id ?? "", { name: "Jay" });
  await page.clock.fastForward("10:00");
  await page.evaluate(() =>
    window.dispatchEvent(new Event("visibilitychange")),
  );
  await expect(
    dialog.getByText("It was lent to Jay a moment ago."),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Copy", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
});

test("a chosen copy that is gone is dropped and asked for again", async ({
  page,
}) => {
  const book = await openToLend(page);
  await addCopy(page, book.id, (await createLocation(page, "Study")).id);
  const dialog = await chooseFromPeople(page, "Dune");
  await page.request.delete(
    `/api/v1/books/${book.id}/copies/${book.copies[0]?.id}`,
  );
  await button(dialog, "Lend to Lena K.").click();
  const other = dialog.getByRole("button", { name: /Study/ });
  await expect(other).toHaveAttribute("aria-pressed", "false");
  await expect(button(dialog, "Try again")).toHaveCount(0);
  await other.click();
  await button(dialog, "Try again").click();
  await expect(dialog).toBeHidden();
});

test("a lend whose answer was lost is not told as somebody else's", async ({
  page,
}) => {
  await openToLend(page);
  const dialog = await chooseFromPeople(page, "Dune");
  await page.route(
    "**/api/v1/loans/lent",
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
  await button(dialog, "Lend to Lena K.").click();
  await expect(dialog.getByRole("alert")).toHaveText(
    "The server cannot be reached.",
  );
  await button(dialog, "Try again").click();
  await expect(dialog).toBeHidden();
  expect(await lentCopies(page)).toHaveLength(1);
});

test("the focus goes on when Undo runs out on the book page", async ({
  page,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  await createContact(page, "Lena K.");
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  const copies = page.getByRole("region", { name: "Copies and files" });
  await button(copies, "Lend").click();
  const dialog = page.getByRole("dialog", { name: "Lend Dune" });
  await button(dialog, "Lena K.").click();
  await button(dialog, "Lend to Lena K.").click();
  await page.clock.fastForward(checkMark);
  await expect(button(copies, "Undo")).toBeFocused();
  await page.clock.fastForward(undoTime);
  await expect(button(copies, "Mark returned: Dune")).toBeFocused();
});

test("a lend that ends on another page is told there, with Undo", async ({
  page,
}) => {
  await openToLend(page);
  const dialog = await chooseFromPeople(page, "Dune");
  const held = Promise.withResolvers<void>();
  await page.route("**/api/v1/loans/lent", async (route) => {
    if (route.request().method() === "POST") await held.promise;
    await route.continue();
  });
  await button(dialog, "Lend to Lena K.").click();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.getByRole("link", { name: "Library", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
  held.resolve();
  await expect(toasts(page)).toContainText("Lena K. has Dune");
  await button(toasts(page), "Undo").click();
  await expect.poll(() => lentCopies(page)).toEqual([]);
});

test("Enter in a name's field takes the suggestion and sends nothing", async ({
  page,
}) => {
  await setupAdmin(page);
  await createContact(page, "Lena K.");
  const book = await createBook(page, { title: "Dune", copy: {} });
  await lendCopy(page, book.copies[0]?.id ?? "", { name: "Tobias" });
  await page.goto("/people");
  await button(page, "More for Dune, lent to Tobias").click();
  await page.getByRole("menuitem", { name: "It was someone else" }).click();
  await button(page, "Someone else…").click();
  const name = page.getByLabel("Find or add a person");
  await name.fill("Len");
  await name.press("Enter");
  await expect(button(page, "More for Dune, lent to Lena K.")).toBeVisible();
});

test("Pick a day without a day lends nothing and says so", async ({ page }) => {
  await openToLend(page);
  const dialog = await chooseFromPeople(page, "Dune");
  await button(dialog, "Pick a day").click();
  const day = dialog.getByLabel("Back by");
  await day.fill("");
  await button(dialog, "Lend to Lena K.").click();
  await expect(day).toBeFocused();
  await expect(button(dialog, "Pick a day")).toHaveCount(2);
  expect(await lentCopies(page)).toEqual([]);
});

/** Whether any two of them lie over each other. */
const overlap = (elements: Locator) =>
  elements.evaluateAll((all) => {
    const boxes = all.map((element) => element.getBoundingClientRect());
    return boxes.some((a, i) =>
      boxes
        .slice(i + 1)
        .some(
          (b) =>
            a.left < b.right - 1 &&
            b.left < a.right - 1 &&
            a.top < b.bottom - 1 &&
            b.top < a.bottom - 1,
        ),
    );
  });

test("covers and faces keep apart with text twice as large", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openToLend(page);
  for (const name of ["Jonas", "Aylin", "Tobias"]) {
    await createContact(page, name);
  }
  for (const title of ["Momo", "Emma", "Walden"]) {
    await createBook(page, { title, copy: {} });
  }
  await page.goto("/people");
  await page.addStyleTag({ content: "html { font-size: 200% }" });
  await button(page, "Lend a book").click();
  const dialog = page.getByRole("dialog");
  const covers = dialog.getByRole("listitem").getByRole("button");
  await expect(covers).toHaveCount(4);
  expect(await overlap(covers)).toBe(false);
  await dialog.getByRole("button", { name: "Dune" }).click();
  await expect(button(dialog, "Jonas")).toBeVisible();
  const faces = dialog
    .getByRole("group", { name: "Who gets it?" })
    .locator("button > span:first-child");
  expect(await overlap(faces)).toBe(false);
});

/** Dune lent to Lena on December 1, with the clock stopped later that month. */
async function lendDune(page: Page, dueOn: string | null = null) {
  await stopClock(page, december);
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  const copyId = book.copies[0]?.id ?? "";
  const lena = { name: "Lena" };
  const loan = await lendCopy(page, copyId, lena, "2026-12-01", dueOn);
  return { book, loan };
}

const lentNow = async (page: Page) =>
  (await (await page.request.get("/api/v1/loans/lent")).json()).items;

async function chooseFor(page: Page, menu: string, item: string | RegExp) {
  await button(page, menu).click();
  await page.getByRole("menuitem", { name: item }).click();
}

const lenasMenu = "More for Dune, lent to Lena";

test("an entry deleted on the book page can be taken back in its row", async ({
  page,
}) => {
  const { book } = await lendDune(page);
  await page.goto(`/books/${book.id}`);
  await chooseFor(page, "More for Dune, lent to Lena", "Delete this entry");
  const undo = button(page, "Undo: Loan of “Dune” deleted");
  await expect(undo).toBeFocused();
  await undo.press("Enter");
  await expect(button(page, lenasMenu)).toBeVisible();
  expect(await lentNow(page)).toHaveLength(1);
});

test("an entry deleted on Today can be taken back in its row", async ({
  page,
}) => {
  await lendDune(page, "2026-12-03");
  await page.goto("/today");
  await chooseFor(page, lenasMenu, "Delete this entry");
  const undo = button(page, "Undo: Loan of “Dune” deleted");
  await expect(undo).toBeFocused();
  await undo.press("Enter");
  await expect(button(page, lenasMenu)).toBeVisible();
});

test("a first day before 1900 is not saved", async ({ page }) => {
  await lendDune(page);
  await page.goto("/people");
  await chooseFor(page, lenasMenu, /^Since /);
  const since = page.getByLabel("Started on");
  await since.fill("0202-12-01");
  await since.press("Enter");
  await expect(
    page.getByText("A loan cannot start before 1900."),
  ).toBeVisible();
  expect((await lentNow(page))[0].startedOn).toBe("2026-12-01");
});

test("a return day typed is sent when the page is left", async ({ page }) => {
  await lendDune(page);
  await page.goto("/people");
  await chooseFor(page, lenasMenu, "It came back another day");
  await page.getByLabel("Returned on").fill("2026-12-10");
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Library" })
    .filter({ visible: true })
    .dispatchEvent("click");
  await expect(toasts(page)).toContainText("“Dune” is back");
  await expect.poll(() => lentNow(page)).toHaveLength(0);
});

test("a refused return day stays in its field with the reason", async ({
  page,
}) => {
  const { loan } = await lendDune(page);
  await page.goto("/people");
  await chooseFor(page, lenasMenu, "It came back another day");
  const day = page.getByLabel("Returned on");
  await expect(day).toBeFocused();
  await page.request.patch(`/api/v1/loans/${loan.id}`, {
    data: { startedOn: "2026-12-12" },
  });
  await day.fill("2026-12-10");
  await day.press("Enter");
  await expect(
    page.getByText("A loan cannot end before it starts."),
  ).toBeVisible();
  await expect(day).toHaveValue("2026-12-10");
});

test("a first day after the due day takes the due day along", async ({
  page,
}) => {
  await lendDune(page, "2026-12-03");
  await page.goto("/people");
  await chooseFor(page, lenasMenu, /^Since /);
  const since = page.getByLabel("Started on");
  await since.fill("2026-12-10");
  await since.press("Enter");
  await expect(toasts(page)).toContainText(
    "The due date moved to December 10 too",
  );
  const days = async () => {
    const [{ startedOn, dueOn }] = await lentNow(page);
    return [startedOn, dueOn];
  };
  await expect.poll(days).toEqual(["2026-12-10", "2026-12-10"]);
  await toasts(page).getByRole("button", { name: "Undo" }).click();
  await expect.poll(days).toEqual(["2026-12-01", "2026-12-03"]);
});

test("a note leaves a person changed elsewhere meanwhile", async ({ page }) => {
  const { loan } = await lendDune(page);
  await page.goto("/people");
  await button(page, "Add a note, Dune").click();
  await page.request.patch(`/api/v1/loans/${loan.id}`, {
    data: { contact: { name: "Tom" } },
  });
  await page.getByRole("textbox", { name: "Note" }).fill("Signed");
  await page.keyboard.press("Enter");
  await expect(button(page, "More for Dune, lent to Tom")).toBeVisible();
  expect((await lentNow(page))[0]).toMatchObject({
    note: "Signed",
    contact: { name: "Tom" },
  });
});
