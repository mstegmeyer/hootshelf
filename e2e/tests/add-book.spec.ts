import type { Page } from "@playwright/test";
import { createBook, createLocation } from "../catalogue.ts";
import { expect, find, setupAdmin, test } from "../fixtures.ts";
import {
  dnbOnlyIsbn,
  partlyUnreachableIsbn,
  unreachableIsbn,
} from "../metadata-stub.ts";

// The metadata stub answers with recorded catalogue data: 9780140328721 is
// "Fantastic Mr. Fox", 9780547928227 "The Hobbit", 9783257229530 "Der Vorleser".

const dialog = (page: Page) =>
  page.getByRole("dialog", { name: "Find or add" });
const offer = (page: Page, name: RegExp) =>
  dialog(page).getByRole("option", { name }).first();
const add = (page: Page) =>
  dialog(page).getByRole("button", { name: "Add to your library" });
const added = (page: Page, title: string) =>
  expect(
    dialog(page).getByRole("heading", { name: `${title} is in your library` }),
  ).toBeVisible();
const openMore = (page: Page) =>
  dialog(page).getByText("More", { exact: true }).click();
const whose = (page: Page, name: string) =>
  dialog(page).getByRole("radio", { name });

async function openCard(page: Page, words: string, name: RegExp) {
  await page.goto("/library");
  await find(page, words);
  await offer(page, name).click();
}

async function bookWithIsbn(page: Page, isbn: string) {
  const res = await page.request.get(`/api/v1/books?q=${isbn}`);
  const [item] = (await res.json()).items;
  return (await page.request.get(`/api/v1/books/${item.id}`)).json();
}

test("a French ISBN is looked up in the BnF", async ({ page }) => {
  await setupAdmin(page);
  await openCard(page, "2-07-289509-X", /anomalie/);

  await expect(dialog(page)).toContainText("Hervé Le Tellier");
  await expect(dialog(page)).toContainText("Gallimard, 2020, 332 pages");
  await add(page).click();
  await added(page, "L'anomalie");
  const res = await page.request.get("/api/v1/books?q=anomalie");
  const [item] = (await res.json()).items;
  const book = await page.request.get(`/api/v1/books/${item.id}`);
  expect((await book.json()).sources).toEqual(["bnf"]);
});

test("adding a book by ISBN into the library", async ({ page }) => {
  await setupAdmin(page);
  await createLocation(page, "Home");
  await openCard(page, "978-0-14-032872-1", /Fantastic Mr. Fox/);

  await expect(dialog(page)).toContainText("Roald Dahl");
  await expect(dialog(page)).toContainText("1988, 96 pages");
  await dialog(page).getByRole("button", { name: "Another place" }).click();
  await page.getByRole("treeitem", { name: "Home" }).click();
  await dialog(page).getByRole("button", { name: "Add to Home" }).click();
  await expect(
    dialog(page).getByRole("heading", { name: /Home/ }),
  ).toBeVisible();

  const book = await bookWithIsbn(page, "9780140328721");
  expect(book).toMatchObject({
    sources: ["openlibrary", "googlebooks"],
    copies: [{ location: { path: ["Home"] } }],
  });
  expect(book.coverUrl).not.toBeNull();
});

test("a new place made while adding a book holds its copy", async ({
  page,
}) => {
  await setupAdmin(page);
  await openCard(page, "9780140328721", /Fantastic Mr. Fox/);

  const study = dialog(page).getByRole("button", {
    name: "Study",
    exact: true,
  });
  await dialog(page).getByRole("button", { name: "Another place" }).click();
  await page
    .getByRole("combobox", { name: "Find or add a place" })
    .fill("Study");
  await page.getByRole("treeitem", { name: "Add “Study”" }).dblclick();
  await expect(study).toHaveAttribute("aria-pressed", "true");
  await dialog(page).getByRole("button", { name: "Add to Study" }).click();
  await expect(
    dialog(page).getByRole("heading", { name: /Study/ }),
  ).toBeVisible();

  const book = await bookWithIsbn(page, "9780140328721");
  expect(book.copies).toMatchObject([{ location: { path: ["Study"] } }]);

  // The next book goes to the same place.
  await dialog(page).getByRole("button", { name: "Add another" }).click();
  await dialog(page)
    .getByRole("combobox", { name: "Find or add" })
    .fill("9780547928227");
  await offer(page, /The Hobbit/).click();
  await expect(study).toHaveAttribute("aria-pressed", "true");
});

test("a book only the DNB knows arrives with its cover", async ({ page }) => {
  await setupAdmin(page);
  await openCard(page, dnbOnlyIsbn, /Der Teepalast/);
  // The DNB's cover service does not answer browsers: the server passes it on.
  await expect(
    dialog(page)
      .locator('img[src^="/api/v1/metadata/cover"]')
      .filter({ visible: true }),
  ).toBeVisible();
  await add(page).click();
  await added(page, "Der Teepalast");

  const book = await bookWithIsbn(page, dnbOnlyIsbn);
  expect(book.sources).toEqual(["dnb"]);
  expect(book.coverUrl).not.toBeNull();
});

test("searching by title marks one's own and adds a result", async ({
  page,
}) => {
  await setupAdmin(page);
  await createBook(page, {
    title: "The Reader",
    isbns: ["9780375707971"],
    copy: {},
  });
  await page.goto("/library");
  await find(page, "Der Vorleser");

  await expect(
    dialog(page)
      .getByRole("group", { name: "In your library" })
      .getByRole("option", { name: /The Reader/ }),
  ).toBeVisible();
  await dialog(page)
    .getByRole("group", { name: "Add to your library" })
    .getByRole("option")
    .first()
    .click();
  await expect(dialog(page)).toContainText("Bernhard Schlink");
  await add(page).click();
  await added(page, "Der Vorleser");
});

test("digits that are no ISBN are searched for as a title", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/library");
  await find(page, "9780140328722");
  await expect(offer(page, /Der Vorleser/)).toBeVisible();
});

for (const [name, isbn] of [
  ["unreachable catalogues", unreachableIsbn],
  ["one catalogue that does not answer", partlyUnreachableIsbn],
] as const) {
  test(`${name}: by hand with the ISBN, not "unknown"`, async ({ page }) => {
    await setupAdmin(page);
    await page.goto("/library");
    await find(page, isbn);
    await expect(
      dialog(page).getByRole("group", {
        name: "The catalogues do not answer. Enter it by hand.",
      }),
    ).toBeVisible();
    await expect(
      dialog(page).getByRole("group", { name: "It is not in the list" }),
    ).toHaveCount(0);
    await offer(page, /by hand/).click();
    await openMore(page);
    await expect(
      dialog(page).getByRole("textbox", { name: "ISBN" }),
    ).toHaveValue(isbn);
  });
}

test("a book borrowed from a new person is a loan, not in the library", async ({
  page,
}) => {
  await setupAdmin(page);
  await openCard(page, "9780140328721", /Fantastic Mr. Fox/);
  await whose(page, "Borrowed").check();
  await dialog(page).getByLabel("Find or add a person").fill("Lena");
  await dialog(page)
    .getByRole("button", { name: "Add as borrowed from Lena" })
    .click();
  await expect(
    dialog(page).getByRole("heading", { name: /is borrowed from Lena/ }),
  ).toBeVisible();

  await page.goto("/library");
  await expect(
    page.getByRole("heading", { name: "Your shelves are waiting" }),
  ).toBeVisible();
  await page.goto("/people");
  const lenas = page
    .getByRole("region", { name: /^Books that are away/ })
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: "Lena", exact: true }) });
  await expect(
    lenas.getByRole("link", { name: "Fantastic Mr. Fox" }),
  ).toBeVisible();
});

test("a book only on the wishlist is not in the library", async ({ page }) => {
  await setupAdmin(page);
  await openCard(page, "9780140328721", /Fantastic Mr. Fox/);
  await whose(page, "Wishlist").check();
  await dialog(page)
    .getByRole("button", { name: "Put on my wishlist" })
    .click();
  await expect(
    dialog(page).getByRole("heading", { name: /is on your wishlist/ }),
  ).toBeVisible();

  await page.goto("/library");
  await expect(
    page.getByRole("heading", { name: "Your shelves are waiting" }),
  ).toBeVisible();
  await page.goto("/people");
  await page.getByRole("link", { name: "You 1 book" }).click();
  await expect(
    page
      .getByRole("region", { name: "Your wishlist" })
      .getByRole("link", { name: /Fantastic Mr\. Fox/ }),
  ).toBeVisible();
});

test("the own parameter preselects the ownership", async ({ page }) => {
  await setupAdmin(page);
  const card = async (search: string) => {
    await page.goto(`/library?add=true${search}`);
    await expect(page).toHaveURL(/\/library$/);
    await offer(page, /Fantastic Mr. Fox/).click();
  };

  await card("&own=borrowed&lookupIsbn=%229780140328721%22");
  await expect(whose(page, "Borrowed")).toBeChecked();

  await card("&own=reading-list&lookupIsbn=%229780140328721%22");
  await expect(whose(page, "Wishlist")).toBeChecked();

  // Without `own` the card starts on the library.
  await card("&lookupIsbn=%229780140328721%22");
  await expect(whose(page, "It is ours")).toBeChecked();
});

test("adding a book by ISBN in German", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("language", "de"));
  await setupAdmin(page);
  await page.goto("/library");
  const name = "Finden oder hinzufügen";
  await page.getByRole("button", { name }).click();
  const window = page.getByRole("dialog", { name });
  await window.getByRole("combobox", { name }).fill("3-257-22953-4");
  await window
    .getByRole("option", { name: /Der Vorleser/ })
    .first()
    .click();
  await expect(window).toContainText("Diogenes, 1997, 206 Seiten");
  await window
    .getByRole("button", { name: "Zur Bibliothek hinzufügen" })
    .click();
  await expect(
    window.getByRole("heading", {
      name: "Der Vorleser ist in deiner Bibliothek",
    }),
  ).toBeVisible();
});

// 9783150000014 is a recorded-style entry of Open Library alone, stating the
// series "Reclams Universal Bibliothek", number 1.
test("a series the library lacks is suggested, not filled in", async ({
  page,
}) => {
  await setupAdmin(page);
  await openCard(page, "9783150000014", /Werther/);

  // The details are open, since there is a suggestion to take.
  const series = dialog(page).getByRole("combobox", { name: "Series" });
  await expect(series).toBeVisible();
  await expect(series).toHaveValue("");
  await expect(dialog(page).getByLabel("Number")).toBeDisabled();
  await dialog(page)
    .getByRole("button", { name: "Reclams Universal Bibliothek" })
    .click();

  await expect(series).toHaveValue("Reclams Universal Bibliothek");
  await expect(dialog(page).getByLabel("Number")).toHaveValue("1");
  await expect(
    dialog(page).getByRole("button", { name: "Reclams Universal Bibliothek" }),
  ).toBeHidden();
});

test("a series the library has is filled in", async ({ page }) => {
  await setupAdmin(page);
  const created = await page.request.post("/api/v1/series", {
    data: { name: "Reclams Universal Bibliothek" },
  });
  expect(created.status()).toBe(201);
  await openCard(page, "9783150000014", /Werther/);
  await openMore(page);
  await expect(
    dialog(page).getByRole("combobox", { name: "Series" }),
  ).toHaveValue("Reclams Universal Bibliothek");
  await expect(dialog(page).getByLabel("Number")).toHaveValue("1");
  await expect(dialog(page).getByText("Suggested:")).toBeHidden();
});

test("closing the window opened by an address returns focus to its button", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/library?add=true&title=Dune");
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByRole("button", { name: "Find or add" })).toBeFocused();
});
