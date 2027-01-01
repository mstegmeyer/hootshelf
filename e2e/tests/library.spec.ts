import type { Locator, Page } from "@playwright/test";
import { buildPdf } from "../../apps/server/src/test/epub.ts";
import {
  addFile,
  createBook,
  createCopy,
  createLocation,
  saveCover,
} from "../catalogue.ts";
import {
  bookContents,
  expect,
  rowAction,
  setLanguage,
  setupAdmin,
  test,
} from "../fixtures.ts";
import { lendCopy, returnLoan } from "../loans.ts";
import {
  choose,
  closeFilters,
  filterByGenre,
  filterByPlace,
  openFilters,
  pick,
} from "../pick.ts";
import { setStatus } from "../reading.ts";
import { toasts } from "../toast.ts";

/** The lines the title on a placeholder cover is set in. */
function coverTitleLines(cover: Locator) {
  return cover
    .locator("span[aria-hidden]")
    .first()
    .evaluate((title) => {
      const text = document.createRange();
      text.selectNodeContents(title);
      return new Set([...text.getClientRects()].map((line) => line.top)).size;
    });
}

test("a long one-word title is not cut on its placeholder cover", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Buddenbrooks", copy: {} });
  await setStatus(page.request, book.id, "reading");

  await page.goto("/library");
  const card = page.getByRole("link", { name: /Buddenbrooks/ });
  await expect.poll(() => coverTitleLines(card)).toBe(1);

  await page.goto("/reading");
  const reading = page.getByRole("region", { name: "Currently reading" });
  await expect(reading).toContainText("Buddenbrooks");
  await expect
    .poll(() => coverTitleLines(reading.getByRole("listitem")))
    .toBe(1);
});

/** Keeps covers from loading until the returned function is called. */
async function holdCovers(page: Page) {
  let letThrough = () => {};
  const held = new Promise<void>((resolve) => {
    letThrough = resolve;
  });
  await page.route("**/cover?*", async (route) => {
    await held;
    await route.continue();
  });
  return letThrough;
}

test("a cover's place has the cover's colour until its picture is there", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await saveCover(page, book.id, "#c81e1e");
  const letThrough = await holdCovers(page);

  await page.goto("/library");
  const picture = page.getByRole("link", { name: /Dune/ }).locator("img");
  await expect(picture).toHaveCSS("opacity", "0");
  const [red = 0, green = 255, blue = 255] = await picture.evaluate(
    ({ parentElement }) =>
      getComputedStyle(parentElement as Element)
        .backgroundColor.match(/\d+/g)
        ?.map(Number) ?? [],
  );
  expect(red).toBeGreaterThan(150);
  expect(Math.max(green, blue)).toBeLessThan(80);

  letThrough();
  await expect(picture).toHaveCSS("opacity", "1");
});

test("a cover waits for its picture after another one was removed", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await saveCover(page, book.id, "#c81e1e");
  await page.goto("/library");
  const picture = page.getByRole("link", { name: /Dune/ }).locator("img");
  await expect(picture).toHaveCSS("opacity", "1");
  const comeBackToTab = () =>
    page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));

  await page.request.delete(`/api/v1/books/${book.id}/cover`);
  await comeBackToTab();
  await expect(picture).toHaveCount(0);

  const letThrough = await holdCovers(page);
  await saveCover(page, book.id, "#1e64c8");
  await comeBackToTab();
  await expect(picture).toHaveCSS("opacity", "0");
  letThrough();
  await expect(picture).toHaveCSS("opacity", "1");
});

test("a cover that was loaded before shows at once", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await saveCover(page, book.id, "#c81e1e");
  let fades = 0;
  await page.exposeFunction("countFade", () => fades++);
  await page.addInitScript(() => {
    document.addEventListener("transitionrun", ({ target }) => {
      if (target instanceof HTMLImageElement)
        (window as unknown as { countFade: () => void }).countFade();
    });
  });
  const open = (name: string) =>
    page
      .getByRole("link", { name, exact: true })
      .filter({ visible: true })
      .first()
      .click();

  await page.goto("/library");
  const picture = page.getByRole("link", { name: /Dune/ }).locator("img");
  await expect(picture).toHaveCSS("opacity", "1");
  await expect.poll(() => fades).toBe(1);

  await open("Loans");
  await expect(picture).toHaveCount(0);
  await open("Library");
  await expect(picture).toHaveCSS("opacity", "1");
  expect(fades).toBe(1);

  // On the book's page the small one is there until the large one has loaded.
  await picture.click();
  const pictures = page
    .getByRole("button", { name: "Choose cover" })
    .locator("img");
  await expect(pictures).toHaveCount(2);
  await expect(pictures.last()).toHaveCSS("opacity", "1");
  expect(fades).toBe(2);
});

test("the title and the large cover of a book do not wait for its details", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await saveCover(page, book.id, "#c81e1e");
  await page.goto("/library");
  const never = () => {};
  await page.route(`**/api/v1/books/${book.id}`, never);
  await page.getByRole("link", { name: /Dune/ }).click();

  await expect(page.getByRole("heading", { name: "Dune" })).toBeVisible();
  await expect(page).toHaveTitle("Dune · Hootshelf");
  const pictures = page
    .getByRole("button", { name: "Choose cover" })
    .locator("img");
  await expect(pictures).toHaveCount(2);
  await expect(pictures.last()).toHaveCSS("opacity", "1");
});

/** Whether every line of a clamped title is shown. */
function showsInFull(title: Locator) {
  return title.evaluate(
    (span) =>
      span.scrollHeight <= span.clientHeight &&
      span.scrollWidth <= span.clientWidth,
  );
}

test("titles of two lines show in full under the covers", async ({
  page,
  isMobile,
}) => {
  await setupAdmin(page);
  const title = "Fairy Tales and Stories";
  const book = await createBook(page, { title, copy: {} });
  await setStatus(page.request, book.id, "want");

  await page.goto("/library");
  const gridTitle = page
    .getByRole("list", { name: "Books" })
    .getByTitle(title, { exact: true });
  await expect(gridTitle).toHaveText(title);
  await expect.poll(() => showsInFull(gridTitle)).toBe(true);

  await page.goto("/reading");
  const wantTitle = page
    .getByRole("region", { name: "Want to read" })
    .getByTitle(title, { exact: true });
  // On the phone the section is a tab of its own.
  if (isMobile) {
    await page
      .getByRole("group", { name: "Reading lists" })
      .getByRole("button", { name: "Want to read", exact: true })
      .click();
  }
  await expect(wantTitle).toHaveText(title);
  await expect.poll(() => showsInFull(wantTitle)).toBe(true);
});

test("adding a book by hand shows it in the grid", async ({ page }) => {
  await setupAdmin(page);
  const home = await createLocation(page, "Home");
  await createLocation(page, "Shelf A", home.id);
  await page.goto("/library");
  await expect(page.getByText("Your library is empty.")).toBeVisible();

  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Add book" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Add a book" });
  await dialog.getByRole("tab", { name: "Enter by hand" }).click();
  await dialog.getByLabel("Title", { exact: true }).fill("Dune");
  await dialog.getByLabel("Authors").fill("Frank Herbert");
  await dialog.getByLabel("Pages").fill("612");
  await choose(dialog.getByLabel("Shelf"), "Home", "Shelf A");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog).toBeHidden();

  const card = page.getByRole("link", { name: /Dune/ });
  await expect(card).toBeVisible();
  await expect(card).toContainText("Frank Herbert");
  await expect(page.getByText("1 book", { exact: true })).toBeVisible();

  // The location is remembered for the next book.
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Add book" })
    .click();
  await dialog.getByRole("tab", { name: "Enter by hand" }).click();
  await expect(dialog.getByLabel("Shelf")).toHaveText(/^Shelf A\s*Home$/);
});

test("switching to the list view is remembered", async ({ page, isMobile }) => {
  await setupAdmin(page);
  await createBook(page, { title: "Dune", pageCount: 612, copy: {} });
  await page.goto("/library");

  const list = page.getByRole("button", { name: "List", exact: true });
  await list.click();
  await expect(list).toHaveAttribute("aria-pressed", "true");
  if (!isMobile) {
    await expect(
      page.getByText("My reading", { exact: true }).last(),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: /Dune/ })).toContainText("612");
  }

  await page.reload();
  await expect(list).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("link", { name: /Dune/ })).toBeVisible();
});

test("searching by title, author and ISBN", async ({ page }) => {
  await setupAdmin(page);
  await createBook(page, {
    title: "Dune",
    authors: ["Frank Herbert"],
    copy: {},
  });
  await createBook(page, {
    title: "The Name of the Rose",
    authors: ["Umberto Eco"],
    isbns: ["9780156001311"],
    copy: {},
  });
  await page.goto("/library");
  const search = page.getByRole("searchbox", { name: "Search the library" });

  await search.fill("herbert");
  await expect(page.getByRole("link", { name: /Dune/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Rose/ })).toHaveCount(0);

  await search.fill("0-15-600131-4");
  await expect(page.getByRole("link", { name: /Rose/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Dune/ })).toHaveCount(0);

  await search.fill("nothing like this");
  await expect(
    page.getByText("No books match your search and filters."),
  ).toBeVisible();
});

test("the header counts the books shown of the whole while searching", async ({
  page,
}) => {
  await setupAdmin(page);
  for (const title of ["Dune", "Emma", "Ulysses"]) {
    await createBook(page, { title, authors: ["Someone"], copy: {} });
  }
  await page.goto("/library");
  await expect(page.getByText("3 books")).toBeVisible();

  const search = page.getByRole("searchbox", { name: "Search the library" });
  await search.fill("dune");
  await expect(page.getByText("1 of 3 books")).toBeVisible();

  await search.fill("");
  await expect(page.getByText("3 books", { exact: true })).toBeVisible();
});

test("the German search placeholder fits its field", async ({ page }) => {
  await setupAdmin(page);
  await setLanguage(page, "de");
  await page.goto("/library");

  const search = page.getByRole("searchbox", {
    name: "Bibliothek durchsuchen",
  });
  await expect(search).toHaveAttribute("placeholder", "Titel, Autor, ISBN");
  expect(
    await search.evaluate((input) => input.scrollWidth <= input.clientWidth),
  ).toBe(true);
});

test("a search with a typo suggests the book that was meant", async ({
  page,
}) => {
  await setupAdmin(page);
  await createBook(page, {
    title: "Harry Potter and the Sorcerer's Stone",
    authors: ["J. K. Rowling"],
    copy: {},
  });
  await createBook(page, {
    title: "Dune",
    authors: ["Frank Herbert"],
    copy: {},
  });
  await page.goto("/library");
  await page
    .getByRole("searchbox", { name: "Search the library" })
    .fill("harry poter");

  await expect(page.getByText("No books match")).toBeVisible();
  const suggestions = page.getByRole("region", { name: "Did you mean:" });
  await expect(suggestions.getByRole("link")).toHaveCount(1);
  await expect(
    page.getByRole("link", { name: "Look up “harry poter” in the catalogues" }),
  ).toBeVisible();
  await suggestions
    .getByRole("link", { name: "Harry Potter and the Sorcerer's Stone" })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Harry Potter and the Sorcerer's Stone",
    }),
  ).toBeVisible();
});

// The metadata stub knows "Der Vorleser" by title and 9780140328721 is its
// "Fantastic Mr. Fox"; neither is in the library.
test("a search that finds nothing looks the title up in the catalogues", async ({
  page,
}) => {
  await setupAdmin(page);
  await createBook(page, {
    title: "Dune",
    authors: ["Frank Herbert"],
    copy: {},
  });
  await page.goto("/library");
  await page
    .getByRole("searchbox", { name: "Search the library" })
    .fill("Der Vorleser");
  await page
    .getByRole("link", { name: "Look up “Der Vorleser” in the catalogues" })
    .click();

  const dialog = page.getByRole("dialog", { name: "Add a book" });
  await expect(dialog.getByRole("tab", { name: "Search" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(
    dialog.getByRole("searchbox", { name: "Title, author or ISBN" }),
  ).toHaveValue("Der Vorleser");
  const results = dialog.getByRole("list", { name: "Search results" });
  await expect(results.getByRole("listitem")).toHaveCount(7);
  await expect(results.getByRole("button").first()).toContainText(
    "Der Vorleser",
  );
});

test("a search for an ISBN that finds nothing looks the ISBN up", async ({
  page,
}) => {
  await setupAdmin(page);
  await createBook(page, {
    title: "Dune",
    authors: ["Frank Herbert"],
    copy: {},
  });
  await page.goto("/library");
  await page
    .getByRole("searchbox", { name: "Search the library" })
    .fill("978-0-14-032872-1");
  await page
    .getByRole("link", {
      name: "Look up “978-0-14-032872-1” in the catalogues",
    })
    .click();

  const dialog = page.getByRole("dialog", { name: "Add a book" });
  await expect(dialog).toContainText("Fantastic Mr. Fox");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("link", { name: /Fantastic Mr\. Fox/ }),
  ).toBeVisible();
});

test("filtering by location", async ({ page }) => {
  await setupAdmin(page);
  const home = await createLocation(page, "Home");
  const shelf = await createLocation(page, "Shelf", home.id);
  const lake = await createLocation(page, "Lake house");
  await createBook(page, { title: "Dune", copy: { locationId: shelf.id } });
  await createBook(page, { title: "Momo", copy: { locationId: lake.id } });
  await page.goto("/library");

  const filterBy = (...path: string[]) => filterByPlace(page, ...path);
  const clear = (place: string) =>
    page.getByRole("button", { name: `Remove filter Place: ${place}` }).click();

  await filterBy("Lake house");
  await expect(page.getByRole("link", { name: /Momo/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Dune/ })).toHaveCount(0);

  await clear("Lake house");
  await filterBy("Home");
  await expect(page.getByRole("link", { name: /Dune/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Momo/ })).toHaveCount(0);

  await clear("Home");
  await expect(page.getByRole("link", { name: /Momo/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Dune/ })).toBeVisible();
});

/** Lets the lists of books wait until the returned function is called. */
async function holdLists(page: Page) {
  const answer = Promise.withResolvers<void>();
  await page.route(/\/api\/v1\/books\?/, async (route) => {
    await answer.promise;
    await route.continue();
  });
  return answer.resolve;
}

async function bookInEachPlace(page: Page) {
  await setupAdmin(page);
  for (const [title, place] of [
    ["Dune", "Home"],
    ["Momo", "Lake house"],
  ] as const) {
    const { id } = await createLocation(page, place);
    await createBook(page, { title, copy: { locationId: id } });
  }
}

test("the books stay in sight until a filter's answer is there", async ({
  page,
}) => {
  await bookInEachPlace(page);
  await page.goto("/library");
  const list = page.getByRole("list", { name: "Books" });
  await expect(listed(page)).toHaveText([/Momo/, /Dune/]);
  await expect(list).not.toHaveAttribute("aria-busy");
  await page.evaluate(() => {
    const look = () => {
      const covers = document.querySelectorAll('[aria-label="Books"] li');
      if (covers.length === 0) document.body.dataset.wasEmpty = "";
      requestAnimationFrame(look);
    };
    look();
  });

  const answer = await holdLists(page);
  await filterByPlace(page, "Lake house");
  await expect(page).toHaveURL(/location=/);
  await expect(list).toHaveAttribute("aria-busy", "true");
  await expect(list.locator("..")).toHaveCSS("opacity", "0.6");
  await expect(listed(page)).toHaveText([/Momo/, /Dune/]);
  await expect(page.getByText("2 books", { exact: true })).toBeVisible();

  answer();
  await expect(listed(page)).toHaveText([/Momo/]);
  await expect(page.getByText("1 of 2 books")).toBeVisible();
  await expect(list).not.toHaveAttribute("aria-busy");
  await expect(list.locator("..")).toHaveCSS("opacity", "1");
  await expect(page.locator("[data-was-empty]")).toHaveCount(0);
});

test("the books in sight can be selected and opened while others are on their way", async ({
  page,
}) => {
  await bookInEachPlace(page);
  await page.goto("/library");
  const bar = page.getByRole("region", { name: "Selected books" });
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.getByRole("checkbox", { name: "Dune" }).check();
  const answer = await holdLists(page);
  await filterByPlace(page, "Lake house");
  await expect(page).toHaveURL(/location=/);
  await page.getByRole("checkbox", { name: "Momo" }).check();
  await expect(bar).toContainText("2 selected");
  answer();
  await expect(bar).toContainText("1 selected");
  await page.getByRole("button", { name: "Done", exact: true }).click();

  const another = await holdLists(page);
  await page.getByRole("searchbox").fill("Dune");
  await expect(page).toHaveURL(/q=Dune/);
  await page.getByRole("link", { name: /Momo/ }).click();
  await expect(page.getByRole("heading", { name: "Momo" })).toBeVisible();
  another();
});

test("nothing is done to the selected books of the filter before", async ({
  page,
}) => {
  await bookInEachPlace(page);
  await page.goto("/library");
  const bar = page.getByRole("region", { name: "Selected books" });
  const press = (name: string) =>
    bar.getByRole("button", { name, exact: true });
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.getByRole("checkbox", { name: "Dune" }).check();
  const answer = await holdLists(page);
  await filterByPlace(page, "Lake house");
  await expect(page).toHaveURL(/location=/);

  for (const name of ["All 2 shown", "Move", "Genre", "Remove"]) {
    await expect(press(name)).toHaveAttribute("aria-disabled", "true");
    await press(name).click({ force: true });
  }
  await expect(bar).toContainText("1 selected");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(toasts(page)).toBeEmpty();
  await expect(listed(page)).toHaveCount(2);

  answer();
  await expect(listed(page)).toHaveText([/Momo/]);
  await press("All 1 shown").click();
  await expect(bar).toContainText("1 selected");
  await press("Remove").click();
  await expect(toasts(page)).toContainText("Momo");
});

/** Selection mode with Dune ticked and, one step back, a search for Momo. */
async function tickDuneAfterMomo(page: Page) {
  await page.goto("/library?q=Momo");
  await expect(listed(page)).toHaveText([/Momo/]);
  await page
    .getByRole("link", { name: "Library", exact: true })
    .first()
    .click();
  await expect(listed(page)).toHaveCount(2);
  await filterByPlace(page, "Home");
  await expect(listed(page)).toHaveText([/Dune/]);
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.getByRole("checkbox", { name: "Dune" }).check();
}

/** The list behind an open window, which hides it from the roles. */
const listedBehind = (page: Page) => page.locator('[aria-label="Books"] li');

test("the list of genres keeps its books when Back changes the filter", async ({
  page,
}) => {
  await bookInEachPlace(page);
  await tickDuneAfterMomo(page);
  await page.getByRole("button", { name: "Genre", exact: true }).click();
  const genre = page.getByRole("dialog", { name: "Genre" });
  await expect(genre).toBeVisible();
  await page.goBack();
  await expect(listedBehind(page)).toHaveText([/Momo/]);
  await pick(page, "Crime");
  await expect(toasts(page)).toContainText("1 book now has the genre “Crime”.");
  await page.goto("/library?genre=none");
  await expect(listed(page)).toHaveText([/Momo/]);
});

test("the places to move to keep their books when Back changes the filter", async ({
  page,
}) => {
  await bookInEachPlace(page);
  await tickDuneAfterMomo(page);
  await page.getByRole("button", { name: "Move", exact: true }).click();
  const move = page.getByRole("dialog", { name: "Move to" });
  const from = move.getByText("Moves the copies that are in Home.");
  await expect(from).toBeVisible();
  await page.goBack();
  await expect(listedBehind(page)).toHaveText([/Momo/]);
  await expect(from).toBeVisible();
  await pick(page, "Lake house");
  await expect(toasts(page)).toContainText("Moved 1 book to Lake house.");
});

test("the library says that it waits for the server without a connection", async ({
  page,
}) => {
  await bookInEachPlace(page);
  await page.goto("/library");
  await expect(listed(page)).toHaveCount(2);
  const unreachable = page.getByText("The server cannot be reached.");
  await page.context().setOffline(true);
  await expect(unreachable).toHaveCount(0);
  await page.getByRole("searchbox").fill("Dune");
  await expect(unreachable).toBeVisible();
  await expect(listed(page)).toHaveCount(2);

  await page.context().setOffline(false);
  await expect(listed(page)).toHaveText([/Dune/]);
  await expect(unreachable).toHaveCount(0);
  await expect(page.getByText("1 of 2 books")).toBeVisible();
});

test("that nothing was found stays until the next answer is there", async ({
  page,
}) => {
  await bookInEachPlace(page);
  await page.goto("/library?q=Zauberberg");
  const nothing = page.getByText("No books match your search and filters.");
  await expect(nothing).toBeVisible();
  const answer = await holdLists(page);
  await page.getByRole("searchbox").fill("Dune");
  await expect(page).toHaveURL(/q=Dune/);
  await expect(nothing).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Look up “Zauberberg” in the catalogues" }),
  ).toBeVisible();
  answer();
  await expect(listed(page)).toHaveText([/Dune/]);
  await expect(nothing).toHaveCount(0);
});

test("an error takes the place of the books that were in sight", async ({
  page,
}) => {
  await bookInEachPlace(page);
  await page.goto("/library");
  await expect(listed(page)).toHaveCount(2);
  const lists = /\/api\/v1\/books\?/;
  await page.route(lists, (route) => route.fulfill({ status: 400 }));
  await page.getByRole("searchbox").fill("Dune");
  const error = page.getByRole("alert");
  await expect(error).toBeVisible();
  await expect(listed(page)).toHaveCount(0);
  await page.unroute(lists);
  await error.getByRole("button", { name: "Try again" }).click();
  await expect(listed(page)).toHaveText([/Dune/]);
  await expect(error).toHaveCount(0);
});

test("more books load while scrolling and come back after visiting one", async ({
  page,
}) => {
  await setupAdmin(page);
  for (let i = 1; i <= 45; i++) {
    await createBook(page, {
      title: `Book ${String(i).padStart(2, "0")}`,
      copy: {},
    });
  }
  await page.goto("/library");
  await expect(page.getByText("30 of 45 shown")).toBeVisible();

  // Newest first, so the first book is at the very end.
  const last = page.getByRole("link", { name: /Book 01/ });
  await expect(async () => {
    await page
      .getByRole("link", { name: /Book \d+/ })
      .last()
      .scrollIntoViewIfNeeded();
    await expect(last).toBeVisible({ timeout: 500 });
  }).toPass();
  await expect(page.getByText("45 of 45 shown")).toBeVisible();

  await last.scrollIntoViewIfNeeded();
  await last.click();
  await expect(page.getByRole("heading", { name: "Book 01" })).toBeVisible();

  await page.goBack();
  await expect(page.getByText("45 of 45 shown")).toBeVisible();
  await expect(last).toBeInViewport();
});

test("the library loads fully with the keyboard", async ({ page }) => {
  await setupAdmin(page);
  for (let i = 1; i <= 45; i++) {
    await createBook(page, {
      title: `Book ${String(i).padStart(2, "0")}`,
      copy: {},
    });
  }
  // Scrolling must not load anything: only the button can.
  await page.addInitScript(() => {
    window.IntersectionObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    } as unknown as typeof IntersectionObserver;
  });
  await page.goto("/library");
  const shown = page.getByText("30 of 45 shown");
  await expect(shown).toBeVisible();
  await expect(shown).toHaveAttribute("aria-live", "polite");

  const loadMore = page.getByRole("button", { name: "Load more" });
  await loadMore.focus();
  await expect(loadMore).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(page.getByText("45 of 45 shown")).toBeVisible();
  await expect(loadMore).toHaveCount(0);
});

test("Load more has the ring, is pressed once and keeps the focus", async ({
  page,
}) => {
  await setupAdmin(page);
  for (let i = 1; i <= 31; i++) {
    await createBook(page, { title: `Book ${i}`, copy: {} });
  }
  await page.addInitScript(() => {
    window.IntersectionObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    } as unknown as typeof IntersectionObserver;
  });
  const more = Promise.withResolvers<void>();
  let asked = 0;
  await page.route(/\/api\/v1\/books\?.*cursor=/, async (route) => {
    asked += 1;
    await more.promise;
    await route.continue();
  });
  await page.goto("/library");
  const loadMore = page.getByRole("button", { name: "Load more" });
  await loadMore.press("Enter");
  await expect(loadMore).toHaveAttribute("aria-busy", "true");
  await expect(loadMore.locator("svg")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(loadMore).toBeFocused();
  expect(asked).toBe(1);
  more.resolve();
  await expect(listed(page)).toHaveCount(31);
});

test("several books move to another place and take a genre in one go", async ({
  page,
  isMobile,
}) => {
  await setupAdmin(page);
  await createLocation(page, "Study");
  for (const title of ["Dune", "Emma", "Ulysses"]) {
    await createBook(page, { title, copy: {} });
  }
  await page.goto("/library");
  const books = page.getByRole("list", { name: "Books" }).getByRole("listitem");
  await expect(books).toHaveCount(3);
  const select = page.getByRole("button", { name: "Select", exact: true });
  const done = page.getByRole("button", { name: "Done", exact: true });
  const bar = page.getByRole("region", { name: "Selected books" });
  const press = (name: string) =>
    bar.getByRole("button", { name, exact: true });

  // WebKit does not focus a button that is clicked.
  await select.press("Enter");
  await expect(done).toBeFocused();
  await expect(page.getByRole("checkbox")).toHaveCount(3);
  await page.keyboard.press("Escape");
  await expect(bar).toHaveCount(0);
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await expect(select).toBeFocused();

  await select.click();
  for (const name of ["Move", "Genre", "Remove"]) {
    await press(name).click();
    await expect(toasts(page)).toContainText("Choose books first");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await page.getByRole("checkbox", { name: "Dune" }).check();
  // The whole card toggles its book.
  await books.filter({ hasText: "Emma" }).click();
  await expect(page.getByRole("checkbox", { name: "Emma" })).toBeChecked();
  await expect(bar).toContainText("2 selected");
  if (isMobile) {
    const tabBar = await page
      .getByRole("navigation", { name: "Main" })
      .boundingBox();
    const barBox = await bar.boundingBox();
    expect(barBox && tabBar && barBox.y + barBox.height).toBeLessThanOrEqual(
      tabBar?.y ?? 0,
    );
  }

  await press("Move").click();
  await pick(page, "Study");
  await expect(toasts(page)).toContainText("Moved 2 books to Study.");
  // The selection stays, for the genre to follow.
  await expect(bar).toContainText("2 selected");
  await expect(press("Move")).toBeFocused();

  await press("Genre").click();
  await pick(page, "Crime");
  await expect(toasts(page)).toContainText(
    "2 books now have the genre “Crime”.",
  );
  await expect(bar).toContainText("2 selected");
  await done.click();
  await expect(bar).toHaveCount(0);

  await page.goto("/library?genre=none");
  await expect(books).toHaveCount(1);
  await expect(books).toContainText(["Ulysses"]);
  await filterByGenre(page, "Crime");
  await expect(books).toHaveCount(2);

  await select.click();
  await press("All 2 shown").click();
  await press("Genre").click();
  await pick(page, "No genre");
  await expect(toasts(page)).toContainText("2 books have no genre now.");
  await expect(books).toHaveCount(0);
  await toasts(page).getByRole("button", { name: "Undo" }).click();
  await expect(books).toContainText(["Emma", "Dune"]);
});

test("a move is taken back, but not for a book moved on since", async ({
  page,
}) => {
  await setupAdmin(page);
  await createLocation(page, "Study");
  const lake = await createLocation(page, "Lake house");
  const attic = await createLocation(page, "Attic");
  const dune = await createBook(page, {
    title: "Dune",
    copy: { locationId: attic.id },
  });
  await createBook(page, { title: "Emma", copy: { locationId: lake.id } });
  await page.goto("/library");
  const bar = page.getByRole("region", { name: "Selected books" });
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await bar.getByRole("button", { name: "All 2 shown" }).click();
  await bar.getByRole("button", { name: "Move", exact: true }).click();
  await pick(page, "Study");
  await expect(toasts(page)).toContainText("Moved 2 books to Study.");

  await page.request.patch(
    `/api/v1/books/${dune.id}/copies/${dune.copies[0]?.id}`,
    { data: { locationId: lake.id } },
  );
  // A first try that fails keeps the button.
  const back = "**/api/v1/books/move-copies/back";
  await page.route(back, (route) => route.abort());
  const undo = toasts(page).getByRole("button", { name: "Undo" });
  await undo.click();
  await expect(toasts(page)).toContainText("That could not be taken back.");
  await page.unroute(back);
  let sent = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/move-copies/back")) sent += 1;
  });
  // Twice before the message has gone.
  await undo.evaluate((button: HTMLElement) => {
    button.click();
    button.click();
  });
  await expect(toasts(page)).toContainText(
    "1 copy went on since and stayed where it is.",
  );
  expect(sent).toBe(1);
  await expect(listedIn(page, "Emma")).toContainText("Lake house");
  await expect(listedIn(page, "Dune")).toContainText("Lake house");
});

test("an Undo whose answer was lost can be pressed again", async ({ page }) => {
  await setupAdmin(page);
  await createLocation(page, "Study");
  const lake = await createLocation(page, "Lake house");
  await createBook(page, { title: "Emma", copy: { locationId: lake.id } });
  await page.goto("/library");
  await moveAll(page, 1, "Study");
  await expect(toasts(page)).toContainText("Moved 1 book to Study.");

  const back = "**/api/v1/books/move-copies/back";
  await page.route(back, async (route) => {
    await route.fetch();
    await route.abort();
  });
  const undo = toasts(page).getByRole("button", { name: "Undo" });
  await undo.click();
  await expect(toasts(page)).toContainText("That could not be taken back.");
  await page.unroute(back);
  const answered = page.waitForResponse(back);
  await undo.click();
  expect(await (await answered).json()).toEqual({ moved: 1, skipped: 0 });
  await expect(listedIn(page, "Emma")).toContainText("Lake house");
  await expect(toasts(page)).not.toContainText("went on since");
});

test("a move is said and can be taken back when the places cannot be loaded again", async ({
  page,
}) => {
  await setupAdmin(page);
  await createLocation(page, "Study");
  await createBook(page, { title: "Emma", copy: {} });
  await page.goto("/library");
  const bar = page.getByRole("region", { name: "Selected books" });
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await bar.getByRole("button", { name: "All 1 shown" }).click();
  await bar.getByRole("button", { name: "Move", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Move to" })).toContainText(
    "Study",
  );
  await page.route("**/api/v1/locations", (route) =>
    route.fulfill({ status: 400, json: {} }),
  );
  await pick(page, "Study");
  await expect(toasts(page)).toContainText("Moved 1 book to Study.");
  await expect(
    toasts(page).getByRole("button", { name: "Undo" }),
  ).toBeVisible();
});

test("Done forgets where a Shift range starts, and Shift on a card takes one", async ({
  page,
}) => {
  await setupAdmin(page);
  for (const title of ["Ada", "Beowulf", "Candide"]) {
    await createBook(page, { title, copy: {} });
  }
  await page.goto("/library?sort=title");
  const select = page.getByRole("button", { name: "Select", exact: true });
  const bar = page.getByRole("region", { name: "Selected books" });
  await select.click();
  await listedIn(page, "Ada").click();
  await listedIn(page, "Candide").click({ modifiers: ["Shift"] });
  await expect(bar).toContainText("3 selected");
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await select.click();
  await listedIn(page, "Ada").click({ modifiers: ["Shift"] });
  await expect(bar).toContainText("1 selected");
});

/** Selects all `count` books shown and moves them to `place`. */
async function moveAll(page: Page, count: number, place: string) {
  const bar = page.getByRole("region", { name: "Selected books" });
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await bar.getByRole("button", { name: `All ${count} shown` }).click();
  await bar.getByRole("button", { name: "Move", exact: true }).click();
  await pick(page, place);
}

test("the lists of the bar close with Escape before the selection ends", async ({
  page,
}) => {
  await setupAdmin(page);
  await createBook(page, { title: "Dune", copy: {} });
  await page.goto("/library");
  const select = page.getByRole("button", { name: "Select", exact: true });
  await select.press("Enter");
  await page.getByRole("checkbox", { name: "Dune" }).check();
  const bar = page.getByRole("region", { name: "Selected books" });
  for (const [name, list] of [
    ["Move", "Move to"],
    ["Genre", "Genre"],
  ] as const) {
    const open = bar.getByRole("button", { name, exact: true });
    await open.press("Enter");
    const dialog = page.getByRole("dialog", { name: list });
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(open).toBeFocused();
    await expect(bar).toContainText("1 selected");
  }
  await page.keyboard.press("Escape");
  await expect(bar).toHaveCount(0);
  await expect(select).toBeFocused();
});

for (const view of ["covers", "list"]) {
  test(`selecting moves no picture in the ${view}, and Shift takes a range`, async ({
    page,
  }) => {
    await setupAdmin(page);
    for (const title of ["Ada", "Beowulf", "Candide", "Dune"]) {
      await createBook(page, { title, copy: {} });
    }
    await page.goto(`/library?view=${view}&sort=title`);
    await expect(listed(page)).toHaveCount(4);
    const pictures = () =>
      listed(page).evaluateAll((items) =>
        items.map((item) => {
          const picture = item.querySelector("[data-travels]");
          if (!picture) throw new Error("no cover");
          const { x, y, width, height } = picture.getBoundingClientRect();
          // Pressing "Select" may scroll the page.
          return [x, y + scrollY, width, height].map(Math.round);
        }),
      );
    const before = await pictures();
    await page.getByRole("button", { name: "Select", exact: true }).click();
    await expect(page.getByRole("checkbox")).toHaveCount(4);
    expect(await pictures()).toEqual(before);

    await page.getByRole("checkbox", { name: "Ada" }).check();
    await page
      .getByRole("checkbox", { name: "Candide" })
      .click({ modifiers: ["Shift"] });
    await expect(
      page.getByRole("region", { name: "Selected books" }),
    ).toContainText("3 selected");
  });
}

test("a lent book stays when the selection is removed", async ({ page }) => {
  await setupAdmin(page);
  await createBook(page, { title: "Dune", copy: {} });
  const emma = await createBook(page, { title: "Emma", copy: {} });
  await lendCopy(page, emma.copies[0]?.id ?? "", { name: "Lena" });
  await page.goto("/library");
  await removeSelected(page, "Dune", "Emma");
  await expect(toasts(page)).toContainText("The lent one stays.");
  await expect(listed(page)).toHaveText([/Emma/]);
});

test("the bar of selected books fits a phone in German with large text", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await setupAdmin(page);
  await setLanguage(page, "de");
  await createBook(page, { title: "Dune", copy: {} });
  await page.goto("/library");
  await page.addStyleTag({ content: "html { font-size: 200%; }" });
  await page.getByRole("button", { name: "Auswählen", exact: true }).click();
  await page.getByRole("checkbox", { name: "Dune" }).check();
  const bar = page.getByRole("region", { name: "Ausgewählte Bücher" });
  await expect(bar.getByRole("button")).toHaveCount(4);
  for (const button of await bar.getByRole("button").all()) {
    const box = await button.boundingBox();
    expect(box?.x).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390);
  }
});

test("a book with one of its copies lent stays when the selection is removed", async ({
  page,
}) => {
  await setupAdmin(page);
  const dune = await createBook(page, { title: "Dune", copy: {} });
  await createCopy(page, dune.id);
  await createBook(page, { title: "Emma", copy: {} });
  await lendCopy(page, dune.copies[0]?.id ?? "", { name: "Lena" });
  await page.goto("/library");
  await removeSelected(page, "Dune", "Emma");
  await expect(toasts(page)).toContainText("The lent one stays.");
  await expect(listed(page)).toHaveText([/Dune/]);
});

const listed = (page: Page) =>
  page.getByRole("list", { name: "Books" }).getByRole("listitem");

const listedIn = (page: Page, title: string) =>
  listed(page).filter({ hasText: title });

/** Removes the selected books, none of which has a file to ask about. */
async function removeSelected(page: Page, ...titles: string[]) {
  await page.getByRole("button", { name: "Select", exact: true }).click();
  for (const title of titles) {
    await page.getByRole("checkbox", { name: title }).check();
  }
  const bar = page.getByRole("region", { name: "Selected books" });
  await bar.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(bar).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

test("a copy added since the list was loaded keeps its book when the selection is removed", async ({
  page,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  const dune = await createBook(page, { title: "Dune", copy: {} });
  await createBook(page, { title: "Emma", copy: {} });
  await page.goto("/library");
  await expect(listed(page)).toHaveCount(2);
  await createCopy(page, dune.id);
  await removeSelected(page, "Dune", "Emma");
  await page.clock.fastForward(10_000);
  await expect(toasts(page)).toContainText(
    "“Dune” stays in the library because it was modified in the meantime.",
  );
  await expect(listed(page)).toHaveText([/Dune/]);

  const momo = await createBook(page, { title: "Momo", copy: {} });
  await page.goto("/library");
  await expect(listed(page)).toHaveCount(2);
  await createCopy(page, dune.id);
  await createCopy(page, momo.id);
  await removeSelected(page, "Dune", "Momo");
  await page.clock.fastForward(10_000);
  await expect(toasts(page)).toContainText(
    /^2 books stay in the library because they were modified in the meantime\./,
  );
  await expect(listed(page)).toHaveCount(2);
});

test("selected books leave the library in one step and stay in the reading histories", async ({
  page,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  const dune = await createBook(page, { title: "Dune", copy: {} });
  await createCopy(page, dune.id);
  const emma = await createBook(page, { title: "Emma", copy: {} });
  await setStatus(page.request, emma.id, "reading");
  await createBook(page, { title: "Ulysses", copy: {} });
  await page.goto("/library");
  await expect(listed(page)).toHaveCount(3);
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/books/remove")) sent.push(request.url());
  });

  await removeSelected(page, "Dune", "Emma");
  await expect(listed(page)).toHaveText([/Ulysses/]);
  await expect(toasts(page)).toContainText("Removed 2 books from the library.");
  await toasts(page).getByRole("button", { name: "Undo" }).click();
  await expect(listed(page)).toHaveCount(3);

  await removeSelected(page, "Dune", "Emma");
  await page.clock.fastForward(10_000);
  await expect(page.getByText("1 of 1 shown")).toBeVisible();
  await expect(listed(page)).toHaveText([/Ulysses/]);
  expect(sent).toHaveLength(1);

  await page.goto("/reading");
  await expect(
    page.getByRole("region", { name: "Currently reading" }),
  ).toContainText("Emma");
});

test("undoing the removal of a selection brings back a copy removed before it", async ({
  page,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  const dune = await createBook(page, { title: "Dune", copy: {} });
  await createBook(page, { title: "Emma", copy: {} });
  await page.goto("/library");
  await page.getByRole("link", { name: /Dune/ }).click();
  await rowAction(page, bookContents(page), "Remove this copy");
  await expect(bookContents(page)).toContainText("Copy removed");
  await page
    .getByRole("link", { name: "Library", exact: true })
    .first()
    .click();
  await removeSelected(page, "Dune", "Emma");
  await expect(listed(page)).toHaveCount(0);
  await toasts(page).getByRole("button", { name: "Undo" }).click();
  await expect(listed(page)).toHaveCount(2);
  await page.clock.fastForward(20_000);
  const answer = await page.request.get(`/api/v1/books/${dune.id}`);
  expect((await answer.json()).copies).toHaveLength(1);
  await expect(listed(page)).toHaveCount(2);
});

test("a lent book among several removed ones brings them all back", async ({
  page,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  await createBook(page, { title: "Dune", copy: {} });
  const emma = await createBook(page, { title: "Emma", copy: {} });
  await page.goto("/library");
  await removeSelected(page, "Dune", "Emma");
  await expect(listed(page)).toHaveCount(0);
  await lendCopy(page, emma.copies[0]?.id ?? "", { name: "Lena" });
  await page.clock.fastForward(10_000);
  await expect(toasts(page)).toContainText(
    "2 books could not be deleted. “Emma” is lent out. It can be removed once it is back.",
  );
  await expect(listed(page)).toHaveCount(2);
});

test("books removed one after the other come back together and go together", async ({
  page,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  await createBook(page, { title: "Dune", copy: {} });
  const emma = await createBook(page, { title: "Emma", copy: {} });
  await createBook(page, { title: "Ulysses", copy: {} });
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/books/remove")) sent.push(request.url());
  });
  const undo = toasts(page).getByRole("button", { name: "Undo" });
  const removeBoth = async () => {
    await page.getByRole("link", { name: /Dune/ }).click();
    await page
      .getByRole("button", { name: "Remove from library", exact: true })
      .evaluate((button: HTMLElement) => {
        button.click();
        button.click();
      });
    await expect(listed(page)).toHaveCount(2);
    await expect(toasts(page)).toContainText("Removed “Dune” from the library");
    await page.clock.fastForward(6_000);
    await removeSelected(page, "Emma");
    await expect(listed(page)).toHaveText([/Ulysses/]);
    await expect(toasts(page)).toContainText(
      "Removed 2 books from the library.",
    );
    await expect(undo).toHaveCount(1);
  };
  await page.goto("/library");

  await removeBoth();
  await undo.click();
  await expect(listed(page)).toHaveCount(3);
  await page.clock.fastForward(20_000);
  await page.reload();
  await expect(listed(page)).toHaveCount(3);
  expect(sent).toHaveLength(0);

  await removeBoth();
  const copyId = emma.copies[0]?.id ?? "";
  const loan = await lendCopy(page, copyId, { name: "Lena" });
  await page.clock.fastForward(10_000);
  await expect(toasts(page)).toContainText(
    "2 books could not be deleted. “Emma” is lent out. It can be removed once it is back.",
  );
  await expect(listed(page)).toHaveCount(3);
  await returnLoan(page, loan.id);
  expect(sent).toHaveLength(1);

  await removeBoth();
  await page.clock.fastForward(9_000);
  await expect(undo).toBeVisible();
  expect(sent).toHaveLength(1);
  await page.clock.fastForward(1_000);
  await expect(page.getByText("1 of 1 shown")).toBeVisible();
  await expect(listed(page)).toHaveText([/Ulysses/]);
  expect(sent).toHaveLength(2);
});

test("undoing a removal leaves out books that were being removed before it", async ({
  page,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  for (const title of ["Dune", "Emma", "Ulysses"]) {
    await createBook(page, { title, copy: {} });
  }
  const answer = Promise.withResolvers<void>();
  await page.route(/\/books\/remove$/, async (route) => {
    await answer.promise;
    await route.continue();
  });
  await page.goto("/library");
  await removeSelected(page, "Dune");
  const sent = page.waitForRequest(/\/books\/remove$/);
  await page.clock.fastForward(10_000);
  await sent;
  await removeSelected(page, "Emma");
  await expect(toasts(page)).toContainText("Removed “Emma” from the library");
  await toasts(page).getByRole("button", { name: "Undo" }).click();
  await expect(listed(page)).toHaveText([/Ulysses/, /Emma/]);
  answer.resolve();
  await expect(page.getByText("2 of 2 shown")).toBeVisible();
  await expect(listed(page)).toHaveText([/Ulysses/, /Emma/]);
});

test("a selection with a file asks before it is removed", async ({ page }) => {
  await setupAdmin(page);
  await createBook(page, { title: "Dune", copy: {} });
  const emma = await createBook(page, { title: "Emma", copy: {} });
  await addFile(page, emma.id, {
    name: "emma.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(buildPdf()),
  });
  await page.goto("/library");
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.getByRole("checkbox", { name: "Dune" }).check();
  await page.getByRole("checkbox", { name: "Emma" }).check();
  const bar = page.getByRole("region", { name: "Selected books" });
  await bar.getByRole("button", { name: "Remove…" }).click();
  const dialog = page.getByRole("dialog", {
    name: "Remove 2 books from the library?",
  });
  await expect(dialog).toContainText("Also removed: 2 copies and 1 e-book.");
  await dialog.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(toasts(page)).toContainText("Removed 2 books from the library.");
  await expect(page.getByText("Your library is empty.")).toBeVisible();
});

test("the focus goes to Select when the bar of selected books goes", async ({
  page,
}) => {
  await setupAdmin(page);
  await createBook(page, { title: "Dune", copy: {} });
  await createBook(page, { title: "Ulysses", copy: {} });
  const emma = await createBook(page, { title: "Emma", copy: {} });
  await addFile(page, emma.id, {
    name: "emma.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(buildPdf()),
  });
  await page.goto("/library");
  const select = page.getByRole("button", { name: "Select", exact: true });
  const bar = page.getByRole("region", { name: "Selected books" });
  const remove = (name: string) =>
    bar.getByRole("button", { name, exact: true });

  await select.click();
  await page.getByRole("checkbox", { name: "Dune" }).check();
  await remove("Remove").press("Enter");
  await expect(listed(page)).toHaveCount(2);
  await expect(select).toBeFocused();

  await select.press("Enter");
  await page.getByRole("checkbox", { name: "Emma" }).check();
  await remove("Remove…").press("Enter");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Remove" })
    .click();
  await expect(listed(page)).toHaveText([/Ulysses/]);
  await expect(select).toBeFocused();
});

test("the rest of a long library loads when all the books shown are removed", async ({
  page,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  for (let i = 1; i <= 31; i += 1) {
    await createBook(page, { title: `Book ${i}`, copy: {} });
  }
  // The next books only come once this is let go.
  const more = Promise.withResolvers<void>();
  await page.route(/\/api\/v1\/books\?.*cursor=/, async (route) => {
    await more.promise;
    await route.continue();
  });
  await page.goto("/library");
  await expect(listed(page)).toHaveCount(30);
  await page.getByRole("button", { name: "Select", exact: true }).click();
  const bar = page.getByRole("region", { name: "Selected books" });
  await bar.getByRole("button", { name: "All 30 shown" }).click();
  await expect(bar).toContainText("30 selected");
  await bar.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(listed(page)).toHaveCount(0);
  await expect(page.getByText("Your library is empty.")).toHaveCount(0);
  more.resolve();
  await expect(listed(page)).toHaveText([/Book 1/]);
});

test("a removed book is not suggested, lent or wanted any more", async ({
  page,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  const potter = "Harry Potter";
  const book = await createBook(page, { title: potter, copy: {} });
  await setStatus(page.request, book.id, "want");
  await createBook(page, { title: "Dune", copy: {} });
  const link = page.getByRole("link", { name: potter });
  await page.goto("/library?q=harry+poter");
  const suggestions = page.getByRole("region", { name: "Did you mean:" });
  await expect(suggestions.getByRole("link")).toHaveText([potter]);

  await suggestions.getByRole("link").click();
  await page
    .getByRole("button", { name: "Remove from library", exact: true })
    .click();
  await expect(page).toHaveURL(/q=harry/);
  await expect(page.getByText("No books match")).toBeVisible();
  await expect(link).toHaveCount(0);

  await page.getByRole("link", { name: "Reading", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Currently reading" }),
  ).toBeVisible();
  await expect(link).toHaveCount(0);

  await page.getByRole("link", { name: "Loans", exact: true }).click();
  await page.getByRole("button", { name: "Lend a book" }).click();
  const dialog = page.getByRole("dialog", { name: "Which book?" });
  await dialog.getByRole("searchbox").fill("harry");
  await expect(dialog.getByText("No book on the shelf matches.")).toBeVisible();
});

test("searching the place filter", async ({ page }) => {
  await setupAdmin(page);
  const home = await createLocation(page, "Home");
  for (let number = 1; number <= 7; number++) {
    const shelf = await createLocation(page, `Shelf ${number}`, home.id);
    await createBook(page, {
      title: `Book ${number}`,
      copy: { locationId: shelf.id },
    });
  }
  await page.goto("/library");

  await openFilters(page);
  const search = page.getByRole("combobox", { name: "Find a place" });
  await search.fill("lf 3");
  await expect(page.getByRole("treeitem")).toHaveText(["Home7", "Shelf 31"]);
  await pick(page, "Shelf 3");
  await closeFilters(page);

  await expect(
    page.getByRole("list", { name: "Books" }).getByRole("listitem"),
  ).toContainText(["Book 3"]);
  await expect(
    page.getByRole("button", { name: "Remove filter Place: Shelf 3" }),
  ).toBeVisible();
});
