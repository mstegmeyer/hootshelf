import type { Page } from "@playwright/test";
import { createBook, saveCover } from "../catalogue.ts";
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
import {
  addProgress,
  addTimeProgress,
  chooseStatus,
  finishBook,
  rateBook,
  setStatus,
  signIn,
  statusButton,
  today,
} from "../reading.ts";
import { toasts } from "../toast.ts";

const hour = 3_600_000;
const year = december.getFullYear();

const shelf = (page: Page, of = year) =>
  page.getByRole("region", {
    name: new RegExp(`^(Your|Ben’s|The h).*${of}`),
  });
const month = (page: Page, name: string) =>
  shelf(page).getByRole("list", { name, exact: true });
const kinds = (page: Page) => page.getByRole("group", { name: "Format" });
const years = (page: Page) =>
  page.getByRole("group", { name: "Choose a year" });
const whose = (page: Page) =>
  page.getByRole("combobox", { name: "Whose reading" });
/** The links to books, without that of the empty strip to the library. */
const booksOn = (page: Page) =>
  shelf(page).getByRole("link").filter({ hasNotText: "Library" });
/** What fades and moves of a book on the shelf. */
const spine = (page: Page, title: string) =>
  shelf(page).getByRole("link", { name: title }).locator("> *");

/** Dune in print and Emma as an audiobook in March, Kindred as an e-book in May. */
async function threeKinds(page: Page) {
  const dune = await createBook(page, {
    title: "Dune",
    authors: ["Frank Herbert"],
    pageCount: 412,
    copy: {},
  });
  const kindred = await createBook(page, {
    title: "Kindred",
    authors: ["Octavia E. Butler"],
    pageCount: 288,
    copy: {},
  });
  const emma = await createBook(page, {
    title: "Emma",
    duration: 16 * hour,
    copy: {},
  });
  await finishBook(page.request, dune.id, `${year}-03-03`);
  await rateBook(page.request, dune.id, 5, null, "print");
  await finishBook(page.request, kindred.id, `${year}-05-20`);
  await rateBook(page.request, kindred.id, null, null, "ebook");
  await setStatus(page.request, emma.id, "reading", `${year}-03-01`);
  await addTimeProgress(page.request, emma.id, `${year}-03-10`, 16 * hour);
  await finishBook(page.request, emma.id, `${year}-03-28`);
  await rateBook(page.request, emma.id, 4, null, "audiobook");
  return { dune, kindred, emma };
}

test("the finished books stand in their months, told apart by their type", async ({
  page,
}) => {
  await stopClock(page, december);
  await setupAdmin(page);
  await threeKinds(page);
  await page.goto("/journal");
  await expect(page).toHaveTitle("Journal · Hootshelf");
  await expect(
    page.getByRole("heading", { name: String(year), level: 1 }),
  ).toBeVisible();

  const march = month(page, "March").getByRole("link");
  await expect(march).toHaveCount(2);
  await expect(march.first()).toHaveAccessibleName(
    "Dune, Frank Herbert, Print, 5 stars, March 3",
  );
  await expect(march.last()).toHaveAccessibleName(
    "Emma, Audiobook, 4 stars, March 28",
  );
  await expect(month(page, "May").getByRole("link")).toHaveAccessibleName(
    "Kindred, Octavia E. Butler, E-book, May 20",
  );
  await expect(
    page.getByText(
      "You read 1 printed book and 1 e-book, 700 pages in all, and listened to 1 audiobook for 16 hours. Most pages were in March, most of them in “Dune”.",
    ),
  ).toBeVisible();

  await march.first().click();
  await expect(
    page.getByRole("heading", { name: "Dune", level: 1 }),
  ).toBeVisible();
});

test("choosing a type fades the other books and moves none", async ({
  page,
}) => {
  await stopClock(page, december);
  await setupAdmin(page);
  await threeKinds(page);
  await page.goto("/journal");
  await expect(kinds(page).getByRole("button")).toHaveText([
    "All3",
    "Print1",
    "E-books1",
    "Audiobooks1",
  ]);
  const books = booksOn(page);
  await expect(books).toHaveCount(3);
  const lefts = () =>
    books.evaluateAll((links) =>
      links.map((link) => (link as HTMLElement).offsetLeft),
    );
  const before = await lefts();

  await kinds(page).getByRole("button", { name: "E-books" }).click();
  await expect(page).toHaveURL(/kind=ebook/);
  await expect(books).toHaveCount(3);
  await expect(spine(page, "Kindred")).toHaveCSS("opacity", "1");
  await expect(spine(page, "Dune")).toHaveCSS("opacity", "0.2");
  await expect(spine(page, "Emma")).toHaveCSS("opacity", "0.2");
  expect(await lefts()).toEqual(before);

  await kinds(page).getByRole("button", { name: "E-books" }).click();
  await expect(spine(page, "Dune")).toHaveCSS("opacity", "1");
  await expect(page).not.toHaveURL(/kind=/);
});

test("the year is in the address, and a type it has no book of fades none", async ({
  page,
}) => {
  await stopClock(page, december);
  await setupAdmin(page);
  await threeKinds(page);
  const stoner = await createBook(page, { title: "Stoner", copy: {} });
  await finishBook(page.request, stoner.id, `${year - 1}-07-01`);
  await rateBook(page.request, stoner.id, null, null, "print");

  await page.goto("/journal?kind=ebook");
  await years(page)
    .getByRole("button", { name: String(year - 1) })
    .click();
  await expect(page).toHaveURL(new RegExp(`year=${year - 1}`));
  await page.reload();
  const past = page.getByRole("region", { name: `Your ${year - 1}` });
  const book = past.getByRole("link", { name: "Stoner" });
  await expect(book.locator("> *")).toHaveCSS("opacity", "1");
  await expect(
    kinds(page).getByRole("button", { name: "All" }),
  ).toHaveAttribute("aria-pressed", "true");

  await years(page)
    .getByRole("button", { name: String(year) })
    .click();
  await expect(page).not.toHaveURL(/year=/);
  await expect(spine(page, "Dune")).toHaveCSS("opacity", "0.2");
});

test("the books of a year stay until those of the next are there", async ({
  page,
}) => {
  await stopClock(page, december);
  await setupAdmin(page);
  await threeKinds(page);
  const stoner = await createBook(page, { title: "Stoner", copy: {} });
  await finishBook(page.request, stoner.id, `${year - 1}-07-01`);
  await page.goto("/journal");
  await expect(booksOn(page)).toHaveCount(3);

  const answer = Promise.withResolvers<void>();
  await page.route(`**/api/v1/statistics/finished?*`, async (route) => {
    await answer.promise;
    await route.continue();
  });
  await years(page)
    .getByRole("button", { name: String(year - 1) })
    .click();
  await expect(shelf(page)).toHaveAttribute("aria-busy", "true");
  await expect(booksOn(page)).toHaveCount(3);
  await expect(
    page.getByRole("heading", { name: String(year), level: 1 }),
  ).toBeVisible();

  answer.resolve();
  await expect(
    page.getByRole("heading", { name: String(year - 1), level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: `Your ${year - 1}` }).getByRole("link"),
  ).toHaveCount(1);
});

test("the journal of a member and of everyone at home", async ({
  page,
  playwright,
  baseURL,
}) => {
  await stopClock(page, december);
  await setupAdmin(page);
  const owned = await createBook(page, {
    title: "Stoner",
    pageCount: 300,
    copy: {},
  });
  const outside = await createBook(page, {
    title: "Kindred",
    pageCount: 200,
    wantToRead: true,
  });
  const current = await createBook(page, {
    title: "Dune",
    pageCount: 100,
    copy: {},
  });
  await finishBook(page.request, owned.id, `${year}-01-10`);
  await finishBook(page.request, outside.id, `${year}-01-20`);
  await rateBook(page.request, owned.id, 5);
  await rateBook(page.request, outside.id, 4);
  await setStatus(page.request, current.id, "reading", `${year}-01-05`);
  await addProgress(page.request, current.id, `${year}-01-05`, 40);

  const member = await createMember(page);
  const ben = await playwright.request.newContext({ baseURL });
  await signIn(ben, member);
  await finishBook(ben, owned.id, `${year}-02-03`);
  await rateBook(ben, owned.id, 2);
  await ben.dispose();

  await page.goto("/journal");
  await expect(
    page.getByText("You read 1 printed book and 1 other book, 540 pages"),
  ).toBeVisible();
  await expect(month(page, "January").getByRole("link")).toHaveCount(2);
  await expect(
    kinds(page).getByRole("button", { name: "Not specified" }),
  ).toHaveText("Not specified1");

  await whose(page).selectOption("Ben");
  await expect(page).toHaveURL(/who=/);
  await expect(
    page.getByText("Ben read 1 printed book, 300 pages"),
  ).toBeVisible();
  await expect(month(page, "February").getByRole("link")).toHaveAccessibleName(
    "Stoner, Print, 2 stars, February 3",
  );
  await page.reload();
  await expect(whose(page)).toContainText("Ben");
  await expect(
    page.getByText("Ben read 1 printed book, 300 pages"),
  ).toBeVisible();

  await whose(page).selectOption("Everyone at home");
  await expect(
    page.getByText(
      "Together, you read 2 printed books and 1 other book, 840 pages",
    ),
  ).toBeVisible();
  await expect(booksOn(page)).toHaveCount(3);
  await expect(month(page, "February").getByRole("link")).toHaveAccessibleName(
    "Stoner, Print, 2 stars, February 3, Read by Ben",
  );
});

test("the year and everyone at home work without the members", async ({
  page,
}) => {
  await stopClock(page, december);
  await setupAdmin(page);
  await threeKinds(page);
  // Unlike a 5xx, this is not retried.
  await page.route("**/api/v1/statistics/members", (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.goto("/journal");
  await whose(page).selectOption("Everyone at home");
  await expect(page.getByText("Together, you read 1 printed")).toBeVisible();
  await whose(page).selectOption("Mara");
  await expect(page.getByText("You read 1 printed")).toBeVisible();
});

test("a month and the books without a date open as lists", async ({ page }) => {
  await stopClock(page, december);
  await setupAdmin(page);
  await threeKinds(page);
  const stoner = await createBook(page, { title: "Stoner", copy: {} });
  await finishBook(page.request, stoner.id, null);

  await page.goto("/journal");
  await shelf(page)
    .getByRole("button", { name: /^March/ })
    .click();
  const march = page.getByRole("dialog", { name: `Finished in March ${year}` });
  const dune = march.getByRole("link", { name: /Dune/ });
  await expect(dune).toContainText("March 3");
  await expect(dune.getByRole("img", { name: "5 of 5 stars" })).toBeVisible();
  await expect(dune.getByRole("img", { name: "Print" })).toBeVisible();
  await march.getByRole("button", { name: "Close" }).click();
  await expect(march).toHaveCount(0);

  await page.getByRole("button", { name: "1 book without a date" }).click();
  await expect(
    page
      .getByRole("dialog", { name: "Finished without a date" })
      .getByRole("listitem"),
  ).toHaveText([/Stoner/]);
});

test("the shelf shows as a list, also the next time", async ({ page }) => {
  await stopClock(page, december);
  await setupAdmin(page);
  await threeKinds(page);
  await page.goto("/journal");
  await page.getByRole("button", { name: "Show as a list" }).click();
  await expect(
    month(page, "March").getByRole("listitem").filter({ hasText: "Dune" }),
  ).toContainText("Frank Herbert");

  await page.reload();
  await expect(month(page, "May").getByRole("listitem")).toHaveText([
    /Kindred/,
  ]);
  await kinds(page).getByRole("button", { name: "Audiobooks" }).click();
  await expect(shelf(page).getByRole("listitem")).toHaveText([/Emma/]);

  await page.getByRole("button", { name: "Show as a shelf" }).click();
  await expect(booksOn(page)).toHaveCount(3);
});

test("a read that is being cleared is not on the shelf, a book that leaves the library is", async ({
  page,
}) => {
  await stopClock(page, december);
  await setupAdmin(page);
  const { dune, kindred } = await threeKinds(page);
  // The copies go without a question, and both wait ten seconds.
  await page.goto("/journal");
  await shelf(page).getByRole("link", { name: "Dune" }).click();
  await statusButton(page).click();
  await page.getByRole("menuitem", { name: "Clear status" }).click();
  await page.goBack();
  await expect(booksOn(page)).toHaveCount(2);
  await expect(kinds(page).getByRole("button", { name: "All" })).toHaveText(
    "All2",
  );
  await expect(page.getByText(/^You read 1 e-book, .* Dune/)).toHaveCount(0);
  await page.clock.fastForward(10_000);
  await expect(page.getByText("You read 1 e-book, 288 pages")).toBeVisible();
  expect(
    (await page.request.get(`/api/v1/reading/books/${dune.id}`)).ok(),
  ).toBe(true);

  const res = await page.request.post("/api/v1/books/remove", {
    data: { bookIds: [kindred.id] },
  });
  expect(res.status()).toBe(200);
  await page.reload();
  await expect(
    shelf(page).getByRole("link", { name: "Kindred" }),
  ).toBeVisible();
});

test("a year without books has its empty board", async ({ page }) => {
  await stopClock(page, december);
  await setupAdmin(page);
  await createBook(page, { title: "Emma", copy: {} });
  await page.goto("/journal");
  await expect(
    page.getByText(
      `Nothing finished yet in ${year}. The first book you finish stands here.`,
    ),
  ).toBeVisible();
  await expect(shelf(page).getByText("Dec", { exact: true })).toBeVisible();
  await expect(kinds(page)).toHaveCount(0);
  await expect(page.getByRole("link", { name: /^Look at/ })).toHaveCount(0);

  await page.goto(`/journal?year=${year - 3}`);
  await expect(
    page.getByText(`Nothing finished in ${year - 3}.`),
  ).toBeVisible();
});

test("an empty year stands low and leads to the last one with books", async ({
  page,
}) => {
  await stopClock(page, december);
  await setupAdmin(page);
  const book = await createBook(page, { title: "Stoner", copy: {} });
  await finishBook(page.request, book.id, `${year - 2}-07-01`);
  await page.goto("/journal");
  const look = page.getByRole("link", { name: `Look at ${year - 2}` });
  await expect(look).toBeVisible();
  const board = await shelf(page).getByRole("list").first().boundingBox();
  expect(board?.height).toBeLessThan(150);
  await look.click();
  await expect(page).toHaveURL(new RegExp(`year=${year - 2}`));
  await expect(shelf(page, year - 2).getByRole("link")).toHaveCount(1);
});

test("an error stays on the shelf and can be tried again", async ({ page }) => {
  await stopClock(page, december);
  await setupAdmin(page);
  await threeKinds(page);
  await page.route(
    "**/api/v1/statistics/finished?*",
    (route) => route.fulfill({ status: 404 }),
    { times: 1 },
  );
  await page.goto("/journal");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(years(page).or(whose(page)).first()).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(booksOn(page)).toHaveCount(3);
});

test("the time said is that of the finished audiobooks", async ({ page }) => {
  await stopClock(page, december);
  await setupAdmin(page);
  const audiobook = async (title: string, duration?: number) => {
    const book = await createBook(page, {
      title,
      duration,
      pageCount: 500,
      copy: {},
    });
    await finishBook(page.request, book.id, `${year}-03-03`);
    await rateBook(page.request, book.id, null, null, "audiobook");
  };
  await audiobook("Emma", 10 * hour);
  const other = await createBook(page, {
    title: "Dune",
    duration: hour,
    copy: {},
  });
  await setStatus(page.request, other.id, "reading", `${year}-03-01`);
  await addTimeProgress(page.request, other.id, `${year}-03-02`, hour / 2);

  await page.goto("/journal");
  await expect(
    page.getByText("You listened to 1 audiobook for 10 hours.", {
      exact: true,
    }),
  ).toBeVisible();

  await audiobook("Stoner");
  await page.reload();
  await expect(
    page.getByText("You listened to 2 audiobooks for 10 hours.", {
      exact: true,
    }),
  ).toBeVisible();
});

test("a narrow window never scrolls sideways as a whole", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await stopClock(page, december);
  await setupAdmin(page);
  for (let past = 1; past <= 6; past += 1) {
    const title = `Book ${past}`;
    const book = await createBook(page, { title, copy: {} });
    await finishBook(page.request, book.id, `${year - past}-05-05`);
  }
  await page.goto("/journal");
  await expect(
    years(page).getByRole("button", { name: String(year - 1) }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

for (const width of [390, 768]) {
  test(`the first answer moves nothing at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await stopClock(page, december);
    await setupAdmin(page);
    await threeKinds(page);
    const stoner = await createBook(page, { title: "Stoner", copy: {} });
    await finishBook(page.request, stoner.id, `${year - 1}-07-01`);
    const answer = Promise.withResolvers<void>();
    await page.route("**/api/v1/statistics/finished?*", async (route) => {
      await answer.promise;
      await route.continue();
    });
    await page.goto("/journal");
    const board = shelf(page).getByRole("list").first();
    await expect(board).toBeVisible();
    await expect(
      page.getByText(/^What would you like to read next/),
    ).toBeVisible();
    const top = async () => (await board.boundingBox())?.y ?? 0;
    // The placeholder waits a moment before it shows, but keeps its room.
    const before = await top();
    answer.resolve();
    await expect(booksOn(page)).toHaveCount(3);
    expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(4);
  });
}

test("a link to somebody who has left shows your own year", async ({
  page,
}) => {
  await stopClock(page, december);
  await setupAdmin(page);
  await threeKinds(page);
  await page.goto("/journal?who=gone");
  await expect(page.getByText("You read 1 printed")).toBeVisible();
  await expect(whose(page)).toContainText("Mara");
});

test("contrast mode keeps the shape of books and board", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await stopClock(page, december);
  await setupAdmin(page);
  await threeKinds(page);
  await page.goto("/journal");
  await expect(spine(page, "Dune")).toHaveCSS("border-top-style", "solid");
  await expect(spine(page, "Dune")).toHaveCSS("border-top-width", "1px");
});

/** Four books a month, "Book 1" to "Book 48"; those of January are e-books. */
async function fullYear(page: Page) {
  for (let at = 0; at < 48; at += 1) {
    const book = await createBook(page, {
      title: `Book ${at + 1}`,
      pageCount: 600,
      copy: {},
    });
    const inMonth = String(Math.floor(at / 4) + 1).padStart(2, "0");
    await finishBook(
      page.request,
      book.id,
      `${year}-${inMonth}-0${(at % 4) + 1}`,
    );
    if (at < 4) await rateBook(page.request, book.id, null, null, "ebook");
  }
}

test("the shelf scrolls by itself, starts at this month and follows the focus", async ({
  page,
}) => {
  await stopClock(page, december);
  await setupAdmin(page);
  await fullYear(page);
  await page.goto("/journal");
  const first = shelf(page).getByRole("link", { name: "Book 1," });
  const last = shelf(page).getByRole("link", { name: "Book 48," });
  // Below the strip of wanted books it does not fit a phone's first screen.
  await expect(last).toBeVisible();
  await page.evaluate(() => window.scrollBy(0, 300));
  await expect(last).toBeInViewport({ ratio: 1 });
  await expect(first).not.toBeInViewport();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);

  await first.focus();
  await expect(first).toBeInViewport({ ratio: 1 });
  await last.focus();
  await expect(last).toBeInViewport({ ratio: 1 });

  // The e-books are all in January, out of sight.
  await kinds(page).getByRole("button", { name: "E-books" }).click();
  await expect(first).toBeInViewport({ ratio: 1 });
});

test.describe("with motion", () => {
  test.use({ reducedMotion: "no-preference" });

  test("the figures run to those of another year while the old books fade", async ({
    page,
  }) => {
    await stopClock(page, december);
    await setupAdmin(page);
    await threeKinds(page);
    const stoner = await createBook(page, {
      title: "Stoner",
      pageCount: 300,
      copy: {},
    });
    await finishBook(page.request, stoner.id, `${year - 1}-03-01`);
    await rateBook(page.request, stoner.id, null, null, "print");
    await page.goto("/journal");
    await expect(booksOn(page)).toHaveCount(3);

    await years(page)
      .getByRole("button", { name: String(year - 1) })
      .click();
    await expect(
      page.getByText("You read 1 printed book, 300 pages in all.", {
        exact: true,
      }),
    ).toBeVisible();
    const march = page
      .getByRole("region", { name: `Your ${year - 1}` })
      .getByRole("listitem")
      .filter({ hasText: "Mar" });
    await expect(march.getByText("300", { exact: true })).toBeVisible();
    await expect(march.locator("a")).toHaveCount(1);
  });

  test("the way back from a book leads to its place on the shelf", async ({
    page,
  }) => {
    await stopClock(page, december);
    await setupAdmin(page);
    await fullYear(page);
    await page.goto("/journal");
    const book = shelf(page).getByRole("link", { name: "Book 20," });
    // Centred: the spines still settle while it scrolls.
    await book.evaluate((link) => link.scrollIntoView({ block: "center" }));
    await expect(book).toBeInViewport({ ratio: 1 });
    await book.click();
    await expect(page.getByRole("heading", { name: "Book 20" })).toBeVisible();
    await page.goBack();
    await expect(booksOn(page)).toHaveCount(48);
    await expect(book).toBeInViewport({ ratio: 1 });
    await expect(
      shelf(page).getByRole("link", { name: "Book 48," }),
    ).not.toBeInViewport();
  });
});

const region = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true });
const chart = (page: Page, name: string) =>
  page.getByRole("group", { name, exact: true });
const goals = (page: Page) => region(page, "Goals");

test("time listened shows once there is some", async ({ page }) => {
  const now = await stopClock(page);
  await setupAdmin(page);
  // The entries share a day: dated a day later, a time short of page 40
  // counts nothing.
  const day = today(now);
  const book = await createBook(page, {
    title: "Dune",
    pageCount: 100,
    duration: 36_000_000,
    copy: {},
  });
  await setStatus(page.request, book.id, "reading", day);
  await addProgress(page.request, book.id, day, 40);

  await page.goto("/journal");
  await expect(region(page, "Reading")).toContainText("40 pages read");
  await expect(chart(page, "Hours listened per month")).toHaveCount(0);

  // A chart of nothing but zeros stays away.
  await addTimeProgress(page.request, book.id, day, 8_000);
  await page.reload();
  await expect(region(page, "Reading")).toBeVisible();

  await addTimeProgress(page.request, book.id, day, 1_800_000);
  await page.reload();
  const figures = region(page, "Reading and listening");
  await expect(figures).toContainText("30 min listened");
  const minutes = chart(page, "Minutes listened per month");
  await expect(minutes).toBeVisible();
  // The months stand below the chart and not on its lowest line.
  const bar = await minutes.getByRole("button").boundingBox();
  const month = await minutes
    .getByText(/^(Dec|D)$/)
    .filter({ visible: true })
    .last()
    .boundingBox();
  expect(month?.y).toBeGreaterThanOrEqual((bar?.y ?? 0) + (bar?.height ?? 0));
  await expect(region(page, "What you listened to")).toContainText(
    "30 min so far, you are listening",
  );

  await addTimeProgress(page.request, book.id, day, 10_800_000);
  await page.reload();
  await expect(figures).toContainText("3 h 0 min listened");
  await expect(chart(page, "Hours listened per month")).toBeVisible();
  await figures.getByRole("button", { name: "Show the numbers" }).click();
  await expect(figures.getByRole("table")).toHaveCount(2);
});

test("a month's bar opens the books finished in it", async ({
  page,
  playwright,
  baseURL,
}) => {
  await stopClock(page, december);
  await setupAdmin(page);
  const stoner = await createBook(page, {
    title: "Stoner",
    authors: ["John Williams"],
    pageCount: 300,
    copy: {},
  });
  await finishBook(page.request, stoner.id, `${year}-03-15`);
  const member = await createMember(page);
  const ben = await playwright.request.newContext({ baseURL });
  await signIn(ben, member);
  await finishBook(ben, stoner.id, `${year}-03-20`);
  await ben.dispose();

  await page.goto("/journal");
  const pages = chart(page, "Pages read per month");
  await pages.getByRole("button", { name: "March: 300 pages" }).click();
  const dialog = page.getByRole("dialog", {
    name: `Read in March ${year}`,
  });
  await expect(dialog.getByRole("listitem")).toHaveCount(1);
  await expect(dialog).not.toContainText("Read by");
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toHaveCount(0);

  await whose(page).selectOption({ label: "Everyone at home" });
  await page.getByRole("button", { name: "Show the numbers" }).click();
  await pages.getByRole("button", { name: "March: 600 pages" }).click();
  await expect(dialog.getByRole("listitem")).toHaveCount(2);
});

test("every other bar opens the books behind it", async ({ page }) => {
  await stopClock(page, december);
  await setupAdmin(page);
  const stoner = await createBook(page, {
    title: "Stoner",
    pageCount: 300,
    copy: {},
  });
  const kindred = await createBook(page, { title: "Kindred", copy: {} });
  await finishBook(page.request, stoner.id, `${year}-03-15`);
  await finishBook(page.request, kindred.id, null);

  await page.goto("/journal");
  const open = async (section: string, bar: string, title: string) => {
    await region(page, section).getByRole("button", { name: bar }).click();
    const dialog = page.getByRole("dialog", { name: title });
    await expect(dialog.getByRole("listitem")).toHaveCount(1);
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toHaveCount(0);
  };
  await open("Year by year", `${year}: 1 book`, `Finished in ${year}`);
  await open(
    "Year by year",
    "Without a date: 1 book",
    "Finished without a date",
  );
  await open("Genres", "No genre: 1 book", `No genre, finished in ${year}`);
});

test("the goal is set with steppers, and its removal can be undone", async ({
  page,
}) => {
  await stopClock(page);
  await setupAdmin(page);
  await createBook(page, { title: "Emma", copy: {} });
  const now = new Date();
  await page.goto("/journal");
  await goals(page)
    .getByRole("button", { name: `Set a goal for ${now.getFullYear()}` })
    .click();
  const dialog = page.getByRole("dialog", {
    name: `Reading goal for ${now.getFullYear()}`,
  });
  const books = dialog.getByRole("textbox", { name: "Books" });
  await expect(books).toHaveValue("12");
  await books.press("ArrowUp");
  await books.press("ArrowUp");
  await books.press("ArrowDown");
  await expect(books).toHaveValue("13");
  await books.fill("22");
  await dialog.getByRole("button", { name: "Add pages" }).click();
  await expect(dialog.getByRole("textbox", { name: "Pages" })).toHaveValue(
    "4000",
  );
  await expect(dialog).toContainText("pages a week");
  await dialog.getByRole("button", { name: "Only books" }).click();
  await dialog.getByRole("button", { name: "Save the goal" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(goals(page)).toContainText("0 books, 22 to go");

  await goals(page).getByRole("button", { name: "Change" }).click();
  await dialog.getByRole("button", { name: "Remove goal" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(goals(page)).not.toContainText("22 to go");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(goals(page)).toContainText("0 books, 22 to go");
  await page.reload();
  await expect(goals(page)).toContainText("0 books, 22 to go");
});

const yearNow = new Date().getFullYear();
const goalDialog = (page: Page, of = yearNow) =>
  page.getByRole("dialog", { name: `Reading goal for ${of}` });
const bookField = (page: Page) =>
  goalDialog(page).getByRole("textbox", { name: "Books" });
const saveButton = (page: Page) =>
  goalDialog(page).getByRole("button", { name: "Save the goal" });
const closeButton = (page: Page) =>
  goalDialog(page).getByRole("button", { name: "Close" });
const figuresRequest = /\/api\/v1\/statistics\?/;
const goalRequest = /\/api\/v1\/statistics\/goals\//;

async function withGoal(
  page: Page,
  books: number,
  pages: number | null = null,
) {
  await setupAdmin(page);
  await putGoal(page, books, pages);
  await page.goto("/journal");
}

async function putGoal(page: Page, books: number, pages: number | null) {
  const answer = await page.request.put(`/api/v1/statistics/goals/${yearNow}`, {
    data: { books, pages },
  });
  expect(answer.ok()).toBe(true);
}

const change = (page: Page) =>
  goals(page).getByRole("button", { name: "Change" }).click();

/** Holds every answer of `url` back until the returned function is called. */
async function hold(page: Page, url: RegExp, status?: number) {
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(url, async (route) => {
    await released;
    await (status ? route.fulfill({ status }) : route.continue());
  });
  return release;
}

test("the goal's window takes its numbers from a fresh answer", async ({
  page,
}) => {
  await stopClock(page);
  await withGoal(page, 20);
  await change(page);
  await expect(bookField(page)).toHaveValue("20");
  await closeButton(page).click();

  // As changed on the phone.
  await putGoal(page, 30, null);
  const release = await hold(page, figuresRequest);
  await change(page);
  await expect(goalDialog(page)).toBeVisible();
  await expect(bookField(page)).toHaveCount(0);
  release();
  await expect(bookField(page)).toHaveValue("30");
  await expect(bookField(page)).toBeFocused();
});

test("the goal's window says why it has no numbers", async ({ page }) => {
  await stopClock(page);
  await setupAdmin(page);
  await createBook(page, { title: "Emma", copy: {} });
  await page.goto("/journal");
  const set = goals(page).getByRole("button", { name: `Set a goal for` });
  await expect(set).toBeVisible();
  await page.route(figuresRequest, (route) => route.fulfill({ status: 404 }));
  await set.click();
  await expect(goalDialog(page).getByRole("alert")).toBeVisible();
  await expect(bookField(page)).toHaveCount(0);
  await page.unroute(figuresRequest);
  await goalDialog(page).getByRole("button", { name: "Try again" }).click();
  await expect(bookField(page)).toHaveValue("12");
});

test("Enter saves the goal from either field", async ({ page }) => {
  await stopClock(page);
  await withGoal(page, 20, 4000);
  await change(page);
  const pages = goalDialog(page).getByRole("textbox", { name: "Pages" });
  await pages.fill("5000");
  await pages.press("Enter");
  await expect(goalDialog(page)).toHaveCount(0);
  await expect(goals(page)).toContainText("5,000 to go");
  await change(page);
  await bookField(page).fill("25");
  await bookField(page).press("Enter");
  await expect(goalDialog(page)).toHaveCount(0);
  await expect(goals(page)).toContainText("25 to go");
});

test("saving a goal offline fails and says so", async ({ page }) => {
  await stopClock(page);
  await withGoal(page, 20);
  await change(page);
  await bookField(page).fill("25");
  await page.context().setOffline(true);
  await saveButton(page).click();
  await expect(goalDialog(page).getByRole("alert")).toContainText(
    "The goal was not saved.",
  );
  await page.context().setOffline(false);
});

test("two presses save a goal once", async ({ page }) => {
  await stopClock(page);
  await withGoal(page, 20);
  await change(page);
  await bookField(page).fill("25");
  let saves = 0;
  page.on("request", (request) => {
    if (request.method() === "PUT") saves += 1;
  });
  await saveButton(page).dblclick();
  await expect(goalDialog(page)).toHaveCount(0);
  await expect(goals(page)).toContainText("25 to go");
  expect(saves).toBe(1);
});

test("a goal closed while it saves is shown as saved the next time", async ({
  page,
}) => {
  await stopClock(page);
  await withGoal(page, 20);
  await change(page);
  await bookField(page).fill("25");
  const release = await hold(page, goalRequest);
  await saveButton(page).click();
  await page.keyboard.press("Escape");
  await expect(goalDialog(page)).toHaveCount(0);
  await change(page);
  await expect(goalDialog(page)).toBeVisible();
  await expect(bookField(page)).toHaveCount(0);
  release();
  await expect(bookField(page)).toHaveValue("25");
});

test("a refused save says that the goal and its removal were not taken", async ({
  page,
}) => {
  await stopClock(page);
  await withGoal(page, 20);
  await change(page);
  await goalDialog(page).getByRole("button", { name: "Remove goal" }).click();
  await goals(page).getByRole("button", { name: "Set a goal for" }).click();
  await bookField(page).fill("25");
  const release = await hold(page, goalRequest, 404);
  await saveButton(page).click();
  await page.keyboard.press("Escape");
  release();
  await expect(
    toasts(page).getByText("The goal was not saved or removed."),
  ).toBeVisible();
  await expect(goals(page)).toContainText("20 to go");
});

test("a goal being removed is gone for everyone at home too", async ({
  page,
}) => {
  await stopClock(page);
  await withGoal(page, 20);
  await change(page);
  await goalDialog(page).getByRole("button", { name: "Remove goal" }).click();
  await whose(page).selectOption("Everyone at home");
  await expect(page).toHaveURL(/who=/);
  await expect(page.getByText(/Together|Nothing/).first()).toBeVisible();
  await expect(goals(page)).toHaveCount(0);
});

test("the steppers say their number, and the sentence follows them", async ({
  page,
}) => {
  await stopClock(page, new Date(yearNow, 0, 1, 12));
  await withGoal(page, 12, 300);
  await change(page);
  const dialog = goalDialog(page);
  await expect(dialog).toContainText("About 1 book a month.");
  await bookField(page).fill("23");
  await dialog.getByRole("button", { name: "More books" }).click();
  await expect(
    dialog.getByRole("status").filter({ hasText: /^24$/ }),
  ).toHaveCount(1);
  await expect(
    dialog.getByRole("status").filter({ hasText: "About 2 books a month." }),
  ).toHaveCount(1);
  // A typed number below the smallest step stays.
  await dialog.getByRole("button", { name: "Fewer pages" }).click();
  await expect(dialog.getByRole("textbox", { name: "Pages" })).toHaveValue(
    "300",
  );
});

test("a goal says how one stands, but is not behind in early January", async ({
  page,
}) => {
  await stopClock(page, new Date(yearNow, 0, 3, 12));
  await withGoal(page, 500);
  await expect(goals(page)).toContainText("0 books, 500 to go");
  await expect(goals(page)).not.toContainText("behind");
  await stopClock(page, new Date(yearNow, 0, 20, 12));
  await page.reload();
  await expect(goals(page)).toContainText(
    "0 books, 500 to go, 27 books behind plan",
  );
});

test("December plans the next year", async ({ page }) => {
  await stopClock(page, december);
  await setupAdmin(page);
  await createBook(page, { title: "Emma", copy: {} });
  await page.goto("/journal");
  await goals(page)
    .getByRole("button", { name: `Plan ${year + 1}` })
    .click();
  const dialog = goalDialog(page, year + 1);
  await dialog.getByRole("textbox", { name: "Books" }).fill("24");
  await expect(dialog).toContainText("About 2 books a month.");
  await dialog.getByRole("button", { name: "Save the goal" }).click();
  await expect(dialog).toHaveCount(0);
});

for (const width of [320, 768]) {
  test(`the months' numbers do not overlap at ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await stopClock(page, december);
    await setupAdmin(page);
    // In German, whose times are the widest.
    await setLanguage(page, "de");
    for (const [month, ms] of [
      ["06", 12 * hour + 25 * 60_000],
      ["10", 12 * hour + 25 * 60_000],
      ["12", 11 * hour + 25 * 60_000],
    ] as const) {
      const book = await createBook(page, {
        title: `Book ${month}`,
        duration: 40 * hour,
        copy: {},
      });
      await setStatus(page.request, book.id, "reading", `${year}-${month}-01`);
      await addTimeProgress(page.request, book.id, `${year}-${month}-02`, ms);
    }
    await page.goto("/journal");
    const labels = chart(page, "Gehörte Stunden pro Monat").getByText(
      / Min\.$/,
    );
    await expect(labels).toHaveCount(2);
    const boxes = await labels.evaluateAll((spans) =>
      spans.map((span) => span.getBoundingClientRect().toJSON()),
    );
    for (const [at, box] of boxes.entries()) {
      const next = boxes[at + 1];
      if (next) expect(box.right).toBeLessThanOrEqual(next.left);
    }
  });
}

test("the books of a year are told apart by their format", async ({ page }) => {
  await stopClock(page, december);
  await setupAdmin(page);
  const stoner = await createBook(page, { title: "Stoner", copy: {} });
  const solaris = await createBook(page, {
    title: "Solaris",
    wantToRead: true,
  });
  // Neither owned nor borrowed: nothing tells its format.
  const kindred = await createBook(page, {
    title: "Kindred",
    wantToRead: true,
  });
  await finishBook(page.request, stoner.id, `${year}-03-15`);
  await finishBook(page.request, solaris.id, `${year}-03-16`);
  await rateBook(page.request, solaris.id, null, null, "ebook");
  await finishBook(page.request, kindred.id, `${year}-03-17`);

  await page.goto("/journal");
  await expect(kinds(page).getByRole("button")).toHaveText([
    "All3",
    "Print1",
    "E-books1",
    "Not specified1",
  ]);
  await shelf(page)
    .getByRole("button", { name: /^March/ })
    .click();
  const march = page.getByRole("dialog", { name: `Finished in March ${year}` });
  const item = (title: string) =>
    march.getByRole("listitem").filter({ hasText: title });
  await expect(
    item("Stoner").getByRole("img", { name: "Print" }),
  ).toBeVisible();
  await expect(
    item("Solaris").getByRole("img", { name: "E-book" }),
  ).toBeVisible();
  await expect(
    item("Kindred").getByRole("img", { name: /Print|E-book|Audiobook/ }),
  ).toHaveCount(0);
});

/** Dune, Emma and Kindred to read: the newest stands first. */
async function threeWanted(page: Page) {
  const ids: Record<string, string> = {};
  for (const title of ["Kindred", "Emma", "Dune"]) {
    const book = await createBook(page, { title, copy: {} });
    await setStatus(page.request, book.id, "want");
    ids[title] = book.id;
  }
  return ids;
}

const strip = (page: Page) =>
  page.getByRole("region", { name: "What you want to read next" });
const wantedTitles = (page: Page) =>
  expect.poll(() =>
    strip(page)
      .getByRole("listitem")
      .locator("a > span:nth-of-type(1)")
      .allTextContents(),
  );
const cover = (page: Page, title: string) =>
  strip(page).getByRole("link", { name: title, exact: true });

async function dragOnto(page: Page, title: string, onto: string) {
  const from = await cover(page, title).boundingBox();
  const to = await cover(page, onto).boundingBox();
  if (!from || !to) throw new Error("not on the page");
  await page.mouse.move(from.x + 60, from.y + 60);
  await page.mouse.down();
  await page.mouse.move(to.x + 20, to.y + 60, { steps: 8 });
}

test("a book to read is dragged to its place, which stays", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a finger scrolls the strip");
  await setupAdmin(page);
  await threeWanted(page);
  await page.goto("/journal");
  await wantedTitles(page).toEqual(["Dune", "Emma", "Kindred"]);

  await dragOnto(page, "Kindred", "Dune");
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await wantedTitles(page).toEqual(["Dune", "Emma", "Kindred"]);

  // Let go over the cover that was taken, which would open it.
  await dragOnto(page, "Kindred", "Kindred");
  await page.keyboard.press("Escape");
  // A hand lets go a while after the Escape, and the click opens at once.
  await page.waitForTimeout(100);
  await page.mouse.up();
  await page.waitForTimeout(300);
  expect(page.url()).toMatch(/\/journal$/);

  await dragOnto(page, "Kindred", "Dune");
  await page.mouse.up();
  await wantedTitles(page).toEqual(["Kindred", "Dune", "Emma"]);
  await expect(page.getByText("Moved", { exact: true }).first()).toBeVisible();
  await expect(page).toHaveURL(/\/journal/);
  await page.reload();
  await wantedTitles(page).toEqual(["Kindred", "Dune", "Emma"]);

  await cover(page, "Emma").click();
  await expect(page).toHaveURL(/\/books\//);
});

test("the menu moves a book, says its place and can be undone", async ({
  page,
}) => {
  await setupAdmin(page);
  await threeWanted(page);
  await page.goto("/journal");
  const button = strip(page).getByRole("button", { name: "Move “Dune”" });
  await button.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "Further back" }).press("Enter");
  await wantedTitles(page).toEqual(["Emma", "Dune", "Kindred"]);
  await expect(strip(page).getByText("“Dune” is now 2 of 3")).toBeAttached();
  await expect(button).toBeFocused();
  await page.getByRole("button", { name: "Undo" }).click();
  await wantedTitles(page).toEqual(["Dune", "Emma", "Kindred"]);
});

test("a move past a book that is not wanted any more is refused", async ({
  page,
}) => {
  await setupAdmin(page);
  const ids = await threeWanted(page);
  await page.goto("/journal");
  await wantedTitles(page).toEqual(["Dune", "Emma", "Kindred"]);
  await finishBook(page.request, ids.Emma as string, null);
  await strip(page).getByRole("button", { name: "Move “Dune”" }).click();
  await page.getByRole("menuitem", { name: "Further back" }).click();
  await expect(
    page.getByText("no longer on your list of books to read").first(),
  ).toBeVisible();
  await wantedTitles(page).toEqual(["Dune", "Kindred"]);
});

test("the first book to read is started, which can be undone", async ({
  page,
}) => {
  await setupAdmin(page);
  await threeWanted(page);
  await page.goto("/journal");
  await strip(page).getByRole("button", { name: "Start: Dune" }).click();
  await wantedTitles(page).toEqual(["Emma", "Kindred"]);
  await expect(
    page.getByText("You are reading “Dune” now.").first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await wantedTitles(page).toEqual(["Dune", "Emma", "Kindred"]);
});

test("stopped books have their own list and can be picked up again", async ({
  page,
}) => {
  await setupAdmin(page);
  await createBook(page, { title: "Emma", copy: {} });
  await page.goto("/journal");
  await expect(strip(page)).toContainText("What would you like to read next?");
  const stopped = page.getByRole("button", { name: /^Stopped/ });
  await expect(stopped).toHaveCount(0);

  const dune = await createBook(page, { title: "Dune", copy: {} });
  await setStatus(page.request, dune.id, "reading");
  await setStatus(page.request, dune.id, "abandoned");
  await page.reload();
  await stopped.click();
  await expect(page).toHaveURL(/list=stopped/);
  const list = page.getByRole("list", { name: "Stopped" });
  await expect(list.getByRole("link", { name: "Dune" })).toBeVisible();
  await page.getByRole("button", { name: "Go on reading: Dune" }).click();
  await expect(page.getByText("No book stopped.")).toBeVisible();
});

test("abandoning a book and picking it up again", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Ulysses",
    pageCount: 732,
    copy: {},
  });
  await setStatus(page.request, book.id, "reading");
  await addProgress(page.request, book.id, today(), 148);
  await page.goto(`/books/${book.id}`);
  await chooseStatus(page, "Abandoned");
  await expect(page.getByRole("main")).toContainText("Stopped today");

  await page.goto("/journal?list=stopped");
  await expect(page.getByRole("list", { name: "Stopped" })).toContainText(
    "on page 148",
  );
  await page.getByRole("button", { name: "Go on reading: Ulysses" }).click();
  await expect(page.getByText("No book stopped.")).toBeVisible();

  await page.goto("/today");
  await expect(page.getByRole("main")).toContainText("Page 148 of 732");
});

/** A pointer event of a pointer that Playwright's mouse cannot be. */
const pointer = (page: Page, type: string, init: Record<string, unknown>) =>
  page.evaluate(
    ({ type, init }) => {
      const target =
        type === "pointerdown" ? document.querySelector("[data-drag]") : window;
      target?.dispatchEvent(
        new PointerEvent(type, { bubbles: true, cancelable: true, ...init }),
      );
    },
    { type, init },
  );

test.describe("dragging a wanted book", () => {
  test.skip(({ isMobile }) => isMobile, "a finger scrolls the strip");

  test.beforeEach(async ({ page }) => {
    await setupAdmin(page);
    const ids = await threeWanted(page);
    await saveCover(page, ids.Kindred as string, "#246");
    await page.goto("/journal");
    await wantedTitles(page).toEqual(["Dune", "Emma", "Kindred"]);
  });

  test("a finger elsewhere neither ends nor moves the drag of the mouse", async ({
    page,
  }) => {
    await dragOnto(page, "Kindred", "Dune");
    const finger = { pointerId: 99, pointerType: "touch", button: 0 };
    await pointer(page, "pointerdown", finger);
    await pointer(page, "pointermove", { ...finger, clientX: 900 });
    await pointer(page, "pointerup", finger);
    await expect(page.locator("body > [inert]")).toHaveCount(1);
    await page.mouse.up();
    await wantedTitles(page).toEqual(["Kindred", "Dune", "Emma"]);
  });

  test("a book whose button was let go unseen is put back", async ({
    page,
  }) => {
    await dragOnto(page, "Kindred", "Dune");
    await pointer(page, "pointermove", {
      pointerId: 1,
      pointerType: "mouse",
      buttons: 0,
    });
    await expect(page.locator("body > [inert]")).toHaveCount(0);
    await page.mouse.up();
    await wantedTitles(page).toEqual(["Dune", "Emma", "Kindred"]);
  });

  test("the gap shows at the front and at the end", async ({ page }) => {
    /** Whether the gap is beyond this cover and not cut off by the strip. */
    const seen = async (title: string, side: "before" | "after") => {
      const gap = await strip(page).locator("[data-gap]").boundingBox();
      const list = await strip(page).getByRole("list").boundingBox();
      const beside = await cover(page, title).boundingBox();
      if (!gap || !list || !beside) return false;
      const isThere =
        side === "before" ? gap.x < beside.x : gap.x >= beside.x + beside.width;
      return (
        isThere && gap.x >= list.x && gap.x + gap.width <= list.x + list.width
      );
    };
    await dragOnto(page, "Kindred", "Dune");
    await expect.poll(() => seen("Dune", "before")).toBe(true);
    await page.keyboard.press("Escape");
    await page.mouse.up();
    const from = await cover(page, "Dune").boundingBox();
    const to = await cover(page, "Kindred").boundingBox();
    if (!from || !to) throw new Error("not on the page");
    await page.mouse.move(from.x + 60, from.y + 60);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width - 5, to.y + 60, { steps: 8 });
    await expect.poll(() => seen("Kindred", "after")).toBe(true);
    await page.mouse.up();
  });

  test("a cover is taken without the browser dragging its picture", async ({
    page,
  }) => {
    const picture = cover(page, "Kindred").locator("img");
    await expect(picture).toHaveAttribute("draggable", "false");
    await expect(cover(page, "Kindred")).toHaveCSS("user-select", "none");
    await dragOnto(page, "Kindred", "Dune");
    await page.mouse.up();
    await wantedTitles(page).toEqual(["Kindred", "Dune", "Emma"]);
    await expect(page).toHaveURL(/\/journal/);
  });
});

test("a swipe scrolls the strip, and the menu moves a book", async ({
  browser,
  page,
  browserName,
  baseURL,
}) => {
  test.skip(browserName !== "chromium", "a swipe needs Chromium's input");
  await setupAdmin(page);
  await threeWanted(page);
  const context = await browser.newContext({
    baseURL,
    storageState: await page.context().storageState(),
    viewport: { width: 390, height: 800 },
    hasTouch: true,
    isMobile: true,
  });
  const phone = await context.newPage();
  await phone.goto("/journal");
  await wantedTitles(phone).toEqual(["Dune", "Emma", "Kindred"]);
  const box = await cover(phone, "Emma").boundingBox();
  if (!box) throw new Error("not on the page");
  // Each touch on its own: a gesture that Chromium makes waits for frames, and
  // on a slow machine the finger would rest long enough to take the cover.
  const session = await context.newCDPSession(phone);
  const touch = (type: string, x?: number) =>
    session.send("Input.dispatchTouchEvent", {
      type: type as "touchStart",
      touchPoints: x === undefined ? [] : [{ x, y: box.y + 60 }],
    });
  await Promise.all([
    touch("touchStart", box.x + 60),
    ...[1, 2, 3, 4, 5, 6].map((step) =>
      touch("touchMove", box.x + 60 - step * 30),
    ),
    touch("touchEnd"),
  ]);
  await expect
    .poll(() =>
      strip(phone)
        .getByRole("list")
        .evaluate((list) => list.scrollLeft),
    )
    .toBeGreaterThan(20);
  await wantedTitles(phone).toEqual(["Dune", "Emma", "Kindred"]);

  await strip(phone).getByRole("button", { name: "Move “Dune”" }).tap();
  await phone.getByRole("menuitem", { name: "Further back" }).tap();
  await wantedTitles(phone).toEqual(["Emma", "Dune", "Kindred"]);
  await context.close();
});

test("undoing a start gives back the day it was started before", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await setStatus(page.request, book.id, "reading", "2020-02-03");
  await setStatus(page.request, book.id, "want");
  await page.goto("/journal");
  await strip(page).getByRole("button", { name: "Start: Dune" }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  await wantedTitles(page).toEqual(["Dune"]);
  await expect
    .poll(async () => {
      const res = await page.request.get(`/api/v1/reading/books/${book.id}`);
      return (await res.json()).current;
    })
    .toMatchObject({ status: "want", startedOn: "2020-02-03" });
});

test("two moves that both fail leave the order the server has", async ({
  page,
}) => {
  await setupAdmin(page);
  await threeWanted(page);
  await page.goto("/journal");
  await wantedTitles(page).toEqual(["Dune", "Emma", "Kindred"]);
  const offline = Promise.withResolvers<void>();
  await page.route("**/api/v1/reading/**", async (route) => {
    await offline.promise;
    await route.abort();
  });
  for (let moves = 0; moves < 2; moves += 1) {
    await strip(page).getByRole("button", { name: "Move “Dune”" }).click();
    await page.getByRole("menuitem", { name: "Further back" }).click();
  }
  await wantedTitles(page).toEqual(["Emma", "Kindred", "Dune"]);
  offline.resolve();
  await wantedTitles(page).toEqual(["Dune", "Emma", "Kindred"]);
});

test("a move to the end that fails takes no focus later", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "only a drag moves a book and leaves the focus be");
  await setupAdmin(page);
  for (let number = 51; number >= 1; number -= 1) {
    const book = await createBook(page, { title: `Book ${number}`, copy: {} });
    await setStatus(page.request, book.id, "want");
  }
  await page.route("**/api/v1/reading/want?*cursor=*", (route) =>
    route.abort(),
  );
  await page.goto("/journal");
  await strip(page).getByRole("button", { name: "Move “Book 1”" }).click();
  await page.getByRole("menuitem", { name: "To the end" }).click();
  // The query tries a few times first.
  await expect(
    page.getByText("The server cannot be reached.").first(),
  ).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await dragOnto(page, "Book 3", "Book 2");
  await page.mouse.up();
  await expect(strip(page).getByRole("listitem").nth(1)).toContainText(
    "Book 3",
  );
  await expect(
    strip(page).getByRole("button", { name: "Move “Book 1”" }),
  ).not.toBeFocused();
});

test("after a start the focus is on the next book, then on the heading", async ({
  page,
}) => {
  await setupAdmin(page);
  for (const title of ["Emma", "Dune"]) {
    const book = await createBook(page, { title, copy: {} });
    await setStatus(page.request, book.id, "want");
  }
  await page.goto("/journal");
  await strip(page).getByRole("button", { name: "Start: Dune" }).press("Enter");
  const next = strip(page).getByRole("button", { name: "Start: Emma" });
  await expect(next).toBeFocused();
  await next.press("Enter");
  await expect(
    page.getByRole("heading", { name: "What you want to read next" }),
  ).toBeFocused();
});

/** Dune and Emma stopped. */
async function twoStopped(page: Page) {
  const ids: Record<string, string> = {};
  for (const title of ["Emma", "Dune"]) {
    const book = await createBook(page, { title, copy: {} });
    await setStatus(page.request, book.id, "reading");
    await setStatus(page.request, book.id, "abandoned");
    ids[title] = book.id;
  }
  return ids;
}

const stoppedList = (page: Page) => page.getByRole("list", { name: "Stopped" });

test("after going on the focus is on the next book, then on the heading", async ({
  page,
}) => {
  await setupAdmin(page);
  await twoStopped(page);
  await page.goto("/journal?list=stopped");
  const buttons = stoppedList(page).getByRole("button");
  await expect(buttons).toHaveCount(2);
  await buttons.first().press("Enter");
  await expect(buttons).toHaveCount(1);
  await expect(buttons).toBeFocused();
  await buttons.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
});

test("going on with a book that was finished meanwhile says so", async ({
  page,
}) => {
  await setupAdmin(page);
  const ids = await twoStopped(page);
  await page.goto("/journal?list=stopped");
  await expect(stoppedList(page).getByRole("listitem")).toHaveCount(2);
  await finishBook(page.request, ids.Dune as string, null);
  await page.getByRole("button", { name: "Go on reading: Dune" }).click();
  await expect(
    page.getByText("of “Dune” changed in the meantime").first(),
  ).toBeVisible();
  await expect(stoppedList(page).getByRole("listitem")).toHaveCount(1);
  const res = await page.request.get(`/api/v1/reading/books/${ids.Dune}`);
  expect((await res.json()).current.status).toBe("read");
});

test("a stopped book that is being removed is not listed or counted", async ({
  page,
}) => {
  await setupAdmin(page);
  await twoStopped(page);
  await page.goto("/journal?list=stopped");
  await stoppedList(page).getByRole("link", { name: "Dune" }).click();
  await bookMenu(page, "Remove from library");
  await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
  await page.goBack();
  await expect(stoppedList(page).getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("button", { name: /^Stopped/ })).toHaveText(
    /Stopped\s*1/,
  );
});

test("the strip keeps its height when the books arrive", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await setStatus(page.request, book.id, "want");
  const answer = Promise.withResolvers<void>();
  await page.route("**/api/v1/reading/want?*", async (route) => {
    await answer.promise;
    await route.continue();
  });
  await page.goto("/journal");
  await expect(strip(page)).toBeVisible();
  const height = async () => (await strip(page).boundingBox())?.height ?? 0;
  const before = await height();
  answer.resolve();
  await expect(cover(page, "Dune")).toBeVisible();
  expect(Math.abs((await height()) - before)).toBeLessThanOrEqual(4);
});

test("everyone at home sees the goals that are set, and no others", async ({
  page,
}) => {
  const now = await stopClock(page);
  await setupAdmin(page);
  await createMember(page);
  const book = await createBook(page, {
    title: "Stoner",
    pageCount: 300,
    copy: {},
  });
  await finishBook(page.request, book.id, today(now));
  const saved = await page.request.put(
    `/api/v1/statistics/goals/${now.getFullYear()}`,
    { data: { books: 12, pages: 3000 } },
  );
  expect(saved.ok()).toBe(true);

  await page.goto("/journal");
  await whose(page).selectOption("Everyone at home");
  await expect(goals(page)).toContainText("Mara");
  await expect(goals(page)).toContainText("11 to go");
  await expect(goals(page)).toContainText("2,700 to go");
  await expect(goals(page)).not.toContainText("Ben");
});

test("the members coming in late move nothing on the journal", async ({
  page,
}) => {
  await stopClock(page, december);
  await setupAdmin(page);
  await createMember(page);
  await threeKinds(page);
  const answer = Promise.withResolvers<void>();
  await page.route("**/api/v1/statistics/members", async (route) => {
    await answer.promise;
    await route.continue();
  });
  await page.goto("/journal");
  await expect(booksOn(page)).toHaveCount(3);
  const board = shelf(page).getByRole("list").first();
  const before = await board.boundingBox();

  answer.resolve();
  await expect(whose(page)).toBeVisible();
  expect(await board.boundingBox()).toEqual(before);
});
