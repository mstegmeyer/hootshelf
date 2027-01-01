import type { Page } from "@playwright/test";
import { createBook } from "../catalogue.ts";
import { expect, find, setLanguage, setupAdmin, test } from "../fixtures.ts";
import { addProgress, setStatus, today } from "../reading.ts";

const dialog = (page: Page) =>
  page.getByRole("dialog", { name: "Find or add" });
const field = (page: Page) =>
  dialog(page).getByRole("combobox", { name: "Find or add" });
const option = (page: Page, name: string | RegExp) =>
  dialog(page).getByRole("option", { name });
const marked = (page: Page) =>
  field(page).evaluate((input) => {
    const id = input.getAttribute("aria-activedescendant");
    return document.getElementById(`${id}-label`)?.textContent ?? null;
  });

const dune = { title: "Dune", authors: ["Frank Herbert"], copy: {} };

test("Ctrl K on a book's page finds a book and Enter opens it", async ({
  page,
}) => {
  await setupAdmin(page);
  await createBook(page, dune);
  const other = await createBook(page, { title: "Solaris", copy: {} });
  await page.goto(`/books/${other.id}`);
  await expect(page.getByRole("heading", { name: "Solaris" })).toBeVisible();

  await page.keyboard.press("ControlOrMeta+k");
  await expect(field(page)).toBeFocused();
  await field(page).fill("dune");
  await expect(option(page, "Dune")).toBeVisible();
  await page.keyboard.press("Enter");

  await expect(dialog(page)).toBeHidden();
  await expect(page.getByRole("heading", { name: "Dune" })).toBeVisible();
  await expect(page.getByRole("main")).toBeFocused();
});

test("an empty field has what can be done, and Escape gives the focus back", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { ...dune, pageCount: 896 });
  await setStatus(page.request, book.id, "reading");
  await addProgress(page.request, book.id, today(), 412);
  await page.goto("/library");
  const button = page.getByRole("button", { name: "Find or add" });
  await button.click();

  await expect(option(page, "Dune")).toContainText("Page 412 of 896");
  await expect(option(page, "Lend a book")).toBeVisible();
  await expect(option(page, "Enter a book by hand")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
  await expect(button).toBeFocused();
});

test("finds people by the start of their name", async ({ page }) => {
  await setupAdmin(page);
  const res = await page.request.post("/api/v1/contacts", {
    data: { name: "Lena" },
  });
  expect(res.status()).toBe(201);
  await page.goto("/library");

  await find(page, "le");
  await option(page, "Lena").click();
  await expect(page.getByRole("heading", { name: "Lena" })).toBeVisible();
});

test("offers that come late do not move the marked row", async ({ page }) => {
  await setupAdmin(page);
  let answer = () => {};
  const answered = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route("**/api/v1/metadata/search?*", async (route) => {
    await answered;
    const found = {
      title: "Lending",
      authors: [],
      isbn13: null,
      publishedYear: null,
      coverPreviewUrl: null,
      matches: [],
    };
    await route.fulfill({ json: { items: [found] } });
  });
  // "Lend a book" is there once there is a book.
  await createBook(page, { title: "Emma", copy: {} });
  await page.goto("/library");
  // A command, which the offers then come in above of.
  await find(page, "Lend");
  await expect(
    dialog(page).getByText("Looking in the catalogues"),
  ).toBeVisible();
  await expect.poll(() => marked(page)).toBe("Lend a book");
  answer();

  await expect(
    dialog(page).getByRole("group", { name: "Add to your library" }),
  ).toBeVisible();
  expect(await marked(page)).toBe("Lend a book");
});

test("after adding an offered book the field is back with its text", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/library");
  await find(page, "9780140328721");

  await option(page, /^Fantastic Mr\. Fox/).click();
  await dialog(page)
    .getByRole("button", { name: "Add to your library" })
    .click();
  await dialog(page).getByRole("button", { name: "Add another" }).click();

  await expect(field(page)).toHaveValue("9780140328721");
  await expect(field(page)).toBeFocused();
  await expect(option(page, /^Fantastic Mr\. Fox/)).toHaveCount(1);
  await expect(
    dialog(page).getByRole("group", { name: "In your library" }),
  ).toBeVisible();
});

test("a wish added from one's own page goes on the wishlist", async ({
  page,
}) => {
  await setupAdmin(page);
  const res = await page.request.get("/api/v1/session");
  const { user } = await res.json();
  await page.goto(`/people/home/${user.id}`);
  await page.getByRole("button", { name: "Add a wish" }).click();
  await field(page).fill("9780140328721");
  await option(page, /^Fantastic Mr\. Fox/).click();

  await dialog(page)
    .getByRole("button", { name: "Put on my wishlist" })
    .click();
  await expect(
    dialog(page).getByRole("heading", {
      name: "Fantastic Mr. Fox is on your wishlist",
    }),
  ).toBeVisible();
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
  await page.route("**/api/v1/metadata/search?*", (route) =>
    route.fulfill({ json: { items: [] } }),
  );
  await page.goto("/library");
  await find(page, "harry poter");

  await expect(
    dialog(page).getByRole("group", { name: "Did you mean:" }),
  ).toBeVisible();
  await expect(option(page, "Enter it by hand")).toBeVisible();
  await option(page, /^Harry Potter/).click();
  await expect(
    page.getByRole("heading", { name: /Harry Potter/ }),
  ).toBeVisible();
});

test("without the catalogues the book is entered by hand", async ({ page }) => {
  await setupAdmin(page);
  await page.route("**/api/v1/metadata/search?*", (route) => route.abort());
  await page.goto("/library");
  await find(page, "Emma");

  await expect(
    dialog(page).getByRole("group", {
      name: "The catalogues do not answer. Enter it by hand.",
    }),
  ).toBeVisible();
  await option(page, "Enter it by hand").click();
  await expect(dialog(page).getByLabel("Title", { exact: true })).toHaveValue(
    "Emma",
  );
});

test("the search in the Library's address opens the field", async ({
  page,
}) => {
  await setupAdmin(page);
  await createBook(page, dune);
  await page.goto("/library?q=herbert");
  await page.getByRole("button", { name: "Search “herbert”: change" }).click();
  await expect(field(page)).toHaveValue("herbert");
});

test("the German field fits a phone", async ({ page }) => {
  await setupAdmin(page);
  await setLanguage(page, "de");
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto("/library");
  await page.getByRole("button", { name: "Finden oder hinzufügen" }).click();

  const input = page.getByRole("combobox", { name: "Finden oder hinzufügen" });
  await expect(input).toHaveAttribute(
    "placeholder",
    "Titel, Autor, Person oder ISBN",
  );
  await expect(input).toHaveAttribute("enterkeyhint", "search");
  expect(
    await page
      .getByRole("dialog")
      .evaluate((box) => box.scrollWidth <= box.clientWidth),
  ).toBe(true);
});

test("a command opens the window to lend, and Escape gives the focus back", async ({
  page,
}) => {
  await setupAdmin(page);
  await createBook(page, dune);
  await page.goto("/library");
  await page.getByRole("button", { name: "Find or add" }).click();
  await option(page, "Lend a book").click();

  await expect(page.getByRole("dialog", { name: "Which book?" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Find or add" })).toBeFocused();
});

const lookups = "**/api/v1/metadata/**";
const fox = "9780140328721";

test("another edition of a book one has shows that book", async ({ page }) => {
  await setupAdmin(page);
  await createBook(page, {
    title: "Fantastic Mr. Fox",
    authors: ["Roald Dahl"],
    copy: {},
  });
  await page.goto("/library");
  await find(page, fox);

  await expect(
    dialog(page)
      .getByRole("group", { name: "In your library" })
      .getByRole("option", { name: /Fantastic Mr\. Fox/ }),
  ).toBeVisible();
  await expect(option(page, "Enter it by hand")).toHaveCount(0);
});

test("a wished book is not offered as new", async ({ page }) => {
  await setupAdmin(page);
  await createBook(page, {
    title: "Fantastic Mr. Fox",
    authors: ["Roald Dahl"],
    wantToRead: true,
  });
  await page.goto("/library");
  await find(page, fox);

  await expect(option(page, /Fantastic Mr\. Fox/)).toContainText("Wishlist");
  await expect(
    dialog(page).getByRole("group", { name: "Add to your library" }),
  ).toHaveCount(0);
});

test("by hand after an ISBN keeps the ISBN out of the title", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/library");
  await find(page, "978-0-00-000000-2");
  await option(page, "Enter it by hand").click();

  await expect(dialog(page).getByLabel("Title", { exact: true })).toHaveValue(
    "",
  );
  await dialog(page).getByText("More", { exact: true }).click();
  await expect(dialog(page).getByRole("textbox", { name: "ISBN" })).toHaveValue(
    "9780000000002",
  );
});

test("offline, the books of the words before are not the answer", async ({
  page,
}) => {
  await setupAdmin(page);
  await createBook(page, dune);
  await page.goto("/library");
  await find(page, "dune");
  await expect(option(page, "Dune")).toBeVisible();

  await page.context().setOffline(true);
  await field(page).fill("solaris");
  await expect(
    dialog(page).getByRole("group", { name: "Your library does not answer." }),
  ).toBeVisible();
  await expect(option(page, "Dune")).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/library/);
  await expect(dialog(page)).toBeVisible();
});

test("a failed search of one's own books says so and tries again", async ({
  page,
}) => {
  await setupAdmin(page);
  await createBook(page, dune);
  await page.goto("/library");
  const search = (url: URL) =>
    url.pathname === "/api/v1/books" && url.searchParams.get("q") === "dune";
  await page.route(search, (route) => route.fulfill({ status: 400 }));
  await page.route(lookups, (route) => route.fulfill({ json: { items: [] } }));
  await find(page, "dune");

  const failed = dialog(page).getByRole("group", {
    name: "Your library does not answer.",
  });
  await expect(failed).toBeVisible();
  await expect(option(page, "Enter it by hand")).toHaveCount(0);
  await expect(dialog(page)).not.toContainText("0 books");
  await page.unroute(search);
  await failed.getByRole("option", { name: "Try again" }).click();
  await expect(option(page, "Dune")).toBeVisible();
  await expect(failed).toHaveCount(0);
});

test("Enter while composing belongs to the input method", async ({ page }) => {
  await setupAdmin(page);
  await createBook(page, dune);
  await page.goto("/library");
  await find(page, "dune");
  await expect(option(page, "Dune")).toBeVisible();

  await field(page).dispatchEvent("keydown", {
    key: "Enter",
    isComposing: true,
  });
  await field(page).dispatchEvent("keydown", { key: "Enter", keyCode: 229 });
  await expect(dialog(page)).toBeVisible();
  await expect(page).toHaveURL(/\/library$/);
});

/** Holds every catalogue answer back until the returned function is called. */
async function holdLookups(page: Page) {
  let answer = () => {};
  const answered = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route(lookups, async (route) => {
    await answered;
    await route.fallback();
  });
  return answer;
}

test("a scanner's Enter acts once the ISBN's answer is there", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/library");
  const answer = await holdLookups(page);
  await find(page, fox);
  await page.keyboard.press("Enter");
  await expect(
    dialog(page).getByText("Looking in the catalogues"),
  ).toBeVisible();
  answer();

  await expect(
    dialog(page).getByRole("heading", { name: "Fantastic Mr. Fox" }),
  ).toBeVisible();
});

test("a kept Enter is dropped once the row is marked by hand", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/library");
  const answer = await holdLookups(page);
  await find(page, fox);
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  answer();

  await expect(option(page, /^Fantastic Mr\. Fox/)).toBeVisible();
  await expect(field(page)).toBeVisible();
});

test("Back closes the window and stays on the page", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/journal");
  await page.goto("/library");
  await page.getByRole("button", { name: "Find or add" }).click();
  await expect(field(page)).toBeFocused();
  await page.goBack();

  await expect(dialog(page)).toBeHidden();
  await expect(page).toHaveURL(/\/library$/);
});

test("the added book is opened from its card", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/library");
  await find(page, fox);
  await option(page, /^Fantastic Mr\. Fox/).click();
  await dialog(page)
    .getByRole("button", { name: "Add to your library" })
    .click();
  await dialog(page).getByRole("button", { name: "Open", exact: true }).click();

  await expect(dialog(page)).toBeHidden();
  await expect(
    page.getByRole("heading", { name: "Fantastic Mr. Fox" }),
  ).toBeVisible();
  await expect(page.getByRole("main")).toBeFocused();
});

test("finds one's own by author and by ISBN-10 with hyphens", async ({
  page,
}) => {
  await setupAdmin(page);
  await createBook(page, dune);
  await createBook(page, {
    title: "The Name of the Rose",
    authors: ["Umberto Eco"],
    isbns: ["9780156001311"],
    copy: {},
  });
  await page.goto("/library");
  await find(page, "herbert");
  await expect(option(page, "Dune")).toBeVisible();
  await expect(option(page, /Rose/)).toHaveCount(0);

  await field(page).fill("0-15-600131-4");
  await expect(option(page, /Rose/)).toBeVisible();
  await expect(option(page, "Dune")).toHaveCount(0);
});

test("with nothing anywhere it says so", async ({ page }) => {
  await setupAdmin(page);
  await page.route(lookups, (route) => route.fulfill({ json: { items: [] } }));
  await page.goto("/library");
  await find(page, "nothing like this");

  await expect(
    dialog(page).getByRole("group", { name: "It is not in the list" }),
  ).toBeVisible();
});

test("the Library's link looks the words up in the catalogues", async ({
  page,
}) => {
  await setupAdmin(page);
  await createBook(page, dune);
  await page.goto("/library?q=Der%20Vorleser");
  await page
    .getByRole("button", { name: "Look up “Der Vorleser” in the catalogues" })
    .click();

  await expect(field(page)).toHaveValue("Der Vorleser");
  await expect(
    dialog(page)
      .getByRole("group", { name: "Add to your library" })
      .getByRole("option")
      .first(),
  ).toBeVisible();
});

test("Try again asks the catalogues that did not answer", async ({ page }) => {
  await setupAdmin(page);
  let isDown = true;
  await page.route("**/api/v1/metadata/search?*", (route) =>
    isDown ? route.abort() : route.fallback(),
  );
  await page.goto("/library");
  await find(page, "Der Vorleser");
  await expect(option(page, "Try again")).toBeVisible();

  isDown = false;
  await option(page, "Try again").click();

  await expect(
    dialog(page)
      .getByRole("group", { name: "Add to your library" })
      .getByRole("option", { name: /Der Vorleser/ })
      .first(),
  ).toBeVisible();
  await expect(option(page, "Try again")).toHaveCount(0);
});

test("a late answer for the words before is not shown", async ({ page }) => {
  await setupAdmin(page);
  let answer = () => {};
  const answered = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route(lookups, async (route) => {
    if (route.request().url().includes("zzzz")) {
      return route.fulfill({ json: { items: [] } });
    }
    await answered;
    await route.fallback();
  });
  await page.goto("/library");
  await find(page, "Der Vorleser");
  await expect(
    dialog(page).getByText("Looking in the catalogues"),
  ).toBeVisible();
  await field(page).fill("zzzz");
  await expect(
    dialog(page).getByRole("group", { name: "It is not in the list" }),
  ).toBeVisible();

  const late = page.waitForResponse(/Vorleser/);
  answer();
  await (await late).finished();
  await expect(
    dialog(page).getByRole("group", { name: "Add to your library" }),
  ).toHaveCount(0);
});

test("a found ISBN is added on a card inside the window, and Undo removes it", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/library");
  await find(page, "9780140328721");
  await option(page, /Fantastic Mr. Fox/)
    .first()
    .click();

  const heading = dialog(page).getByRole("heading", {
    name: "Fantastic Mr. Fox",
  });
  await expect(heading).toBeFocused();
  await page.goBack();
  await expect(field(page)).toHaveValue("9780140328721");
  await expect(field(page)).toBeFocused();

  await option(page, /Fantastic Mr. Fox/)
    .first()
    .click();
  await dialog(page)
    .getByRole("button", { name: "Add to your library" })
    .click();
  await expect(
    dialog(page).getByRole("heading", {
      name: "Fantastic Mr. Fox is in your library",
    }),
  ).toBeVisible();
  await dialog(page).getByRole("button", { name: "Undo" }).click();
  await expect(
    dialog(page).getByRole("button", { name: "Undone" }),
  ).toBeVisible();
  await expect(dialog(page).getByRole("button", { name: "Open" })).toHaveCount(
    0,
  );

  const books = await page.request.get("/api/v1/books");
  expect((await books.json()).items).toHaveLength(0);
});

// A wish without an ISBN: offered by the catalogues, and certainly this book.
const wishedFox = {
  title: "Fantastic Mr. Fox",
  authors: ["Roald Dahl"],
  wantToRead: true,
};

async function openFoxCard(page: Page) {
  // A wish of one's own would open its page instead of the card.
  await page.route("**/api/v1/reading/want?*", (route) =>
    route.fulfill({ json: { items: [], nextCursor: null } }),
  );
  await page.goto("/library");
  await find(page, "9780140328721");
  await option(page, /Fantastic Mr. Fox/)
    .first()
    .click();
}

test("Back from the card asks before it drops a typed note", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/library");
  await find(page, "9780140328721");
  await option(page, /Fantastic Mr. Fox/)
    .first()
    .click();
  await dialog(page).getByText("More", { exact: true }).click();
  await dialog(page).getByRole("textbox", { name: "Note" }).fill("a gift");

  const question = page.getByRole("dialog", {
    name: "Discard what you typed?",
  });
  await page.goBack();
  await question.getByRole("button", { name: "Keep editing" }).click();
  await expect(dialog(page).getByRole("textbox", { name: "Note" })).toHaveValue(
    "a gift",
  );
  await dialog(page)
    .getByRole("button", { name: "Back to the results" })
    .click();
  await question.getByRole("button", { name: "Discard" }).click();
  await expect(field(page)).toBeFocused();
});

test("two quick presses add one book, with its note and format", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/library");
  await find(page, "9780140328721");
  await option(page, /Fantastic Mr. Fox/)
    .first()
    .click();
  await dialog(page).getByText("More", { exact: true }).click();
  await dialog(page).getByText("Hardcover", { exact: true }).click();
  await dialog(page).getByRole("textbox", { name: "Note" }).fill("a gift");
  await dialog(page)
    .getByRole("button", { name: "Add to your library" })
    .dblclick();
  await expect(
    dialog(page).getByRole("heading", { name: /is in your library/ }),
  ).toBeVisible();

  const { items } = await (await page.request.get("/api/v1/books")).json();
  expect(items).toHaveLength(1);
  const book = await page.request.get(`/api/v1/books/${items[0].id}`);
  expect((await book.json()).copies).toMatchObject([
    { format: "hardcover", note: "a gift" },
  ]);
});

test("Undo of one more copy leaves the book the library had", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, wishedFox);
  await openFoxCard(page);
  await dialog(page)
    .getByRole("button", { name: "Add to your library" })
    .click();
  await dialog(page).getByRole("button", { name: "Undo" }).click();
  await expect(
    dialog(page).getByRole("button", { name: "Undone" }),
  ).toBeVisible();
  await expect(
    dialog(page).getByRole("button", { name: "Open" }),
  ).toBeVisible();

  const res = await page.request.get(`/api/v1/books/${book.id}`);
  expect((await res.json()).copies).toHaveLength(0);
});

for (const [name, url] of [
  ["a failed start of reading", "**/api/v1/reading/books/*"],
  ["a lost answer", "**/api/v1/books/*/copies"],
] as const) {
  test(`trying again after ${name} makes no second copy`, async ({ page }) => {
    await setupAdmin(page);
    const book = await createBook(page, wishedFox);
    let failed = false;
    await page.route(url, async (route) => {
      const method = route.request().method();
      if (failed || method === "GET") return route.fallback();
      failed = true;
      // The copy is made, only its answer is lost.
      if (method === "POST") await route.fetch();
      return route.abort();
    });
    await openFoxCard(page);
    await dialog(page).getByText("More", { exact: true }).click();
    await dialog(page).getByRole("switch", { name: "I am reading it" }).click();
    const add = dialog(page).getByRole("button", {
      name: "Add to your library",
    });
    await add.click();
    await expect(dialog(page).getByRole("alert")).toBeVisible();
    await dialog(page).getByRole("button", { name: "Try again" }).click();
    await expect(
      dialog(page).getByRole("heading", { name: /is in your library/ }),
    ).toBeVisible();

    const res = await page.request.get(`/api/v1/books/${book.id}`);
    expect((await res.json()).copies).toHaveLength(1);
  });
}

test("Undo also removes the reading status the adding set", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/library");
  await find(page, "9780140328721");
  await option(page, /Fantastic Mr. Fox/)
    .first()
    .click();
  await dialog(page).getByText("More", { exact: true }).click();
  await dialog(page).getByRole("switch", { name: "I am reading it" }).click();
  await dialog(page)
    .getByRole("button", { name: "Add to your library" })
    .click();
  await expect(
    dialog(page).getByRole("heading", {
      name: "Fantastic Mr. Fox is in your library",
    }),
  ).toBeVisible();
  await dialog(page).getByRole("button", { name: "Undo" }).click();
  await expect(
    dialog(page).getByRole("button", { name: "Undone" }),
  ).toBeVisible();

  const books = await page.request.get("/api/v1/books");
  expect((await books.json()).items).toHaveLength(0);
});

test("a title that is the words typed stands first, for Enter", async ({
  page,
}) => {
  await setupAdmin(page);
  await createBook(page, dune);
  await createBook(page, { title: "Dune Messiah", copy: {} });
  await page.goto("/library");

  await find(page, "dune");
  await expect(option(page, "Dune Messiah")).toBeVisible();
  await expect.poll(() => marked(page)).toBe("Dune");
});

test("a command that leads to this page adds no entry to the history", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/library");
  await page.goto("/settings/genres");
  await page.getByRole("button", { name: "Find or add" }).click();
  await option(page, "Edit genres").click();
  await expect(dialog(page)).toBeHidden();

  await page.goBack();
  await expect(page).toHaveURL(/\/library$/);
});

test("after a reload the window stays closed, and Back does not open it", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/library");
  const button = page.getByRole("button", { name: "Find or add" });
  await button.click();
  await option(page, "Enter a book by hand").click();
  await expect(page.getByRole("textbox", { name: "Title" })).toBeVisible();

  await page.reload();
  await expect(button).toBeVisible();
  await expect(dialog(page)).toBeHidden();
  await page.goBack();
  await expect(button).toBeVisible();
  await expect(dialog(page)).toBeHidden();
});

test("a press on a row lasts while the catalogues answer", async ({ page }) => {
  await setupAdmin(page);
  let answer = () => {};
  const answered = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route("**/api/v1/metadata/search?*", async (route) => {
    await answered;
    await route.fulfill({ json: { items: [] } });
  });
  await page.goto("/library");
  const asked = page.waitForRequest("**/api/v1/metadata/search?*");
  await find(page, "by hand");
  const row = option(page, "Enter a book by hand");
  await asked;
  await row.hover();
  await page.mouse.down();
  const answerIn = page.waitForResponse("**/api/v1/metadata/search?*");
  answer();
  await answerIn;
  // Long enough for the answer to be drawn, if it would be.
  await page.waitForTimeout(300);
  await page.mouse.up();

  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue(
    "by hand",
  );
});

test("the card's heading takes the focus without a ring", async ({ page }) => {
  await setupAdmin(page);
  await page.route("**/api/v1/metadata/search?*", (route) =>
    route.fulfill({
      json: {
        items: [
          {
            title: "Momo",
            authors: [],
            isbn13: null,
            publishedYear: null,
            coverPreviewUrl: null,
            matches: [],
          },
        ],
      },
    }),
  );
  await page.goto("/library");
  await find(page, "momo");
  await expect(option(page, /Momo/)).toBeVisible();
  await page.keyboard.press("Enter");

  const heading = dialog(page).getByRole("heading", { name: "Momo" });
  await expect(heading).toBeFocused();
  await expect(heading).toHaveCSS("outline-style", "none");
});
