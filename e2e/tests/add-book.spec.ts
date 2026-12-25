import type { Locator, Page } from "@playwright/test";
import { createBook, createLocation } from "../catalogue.ts";
import { expect, setupAdmin, test } from "../fixtures.ts";
import {
  dnbOnlyIsbn,
  partlyUnreachableIsbn,
  unknownIsbn,
  unreachableIsbn,
} from "../metadata-stub.ts";
import { toasts } from "../toast.ts";

// The metadata stub answers with recorded catalogue data: 9780140328721 is
// "Fantastic Mr. Fox", 9780547928227 "The Hobbit", 9783257229530 "Der Vorleser".

/** The catalogues' recordings know covers of other editions for this ISBN. */
const editionsIsbn = "9781409150541";

async function openDialog(page: Page, search = "") {
  await page.goto(`/library?add=true${search}`);
  return page.getByRole("dialog", { name: "Add a book" });
}

/** Genre, series and format are folded away on the confirm step. */
const openDetails = (dialog: Locator) =>
  dialog.getByText("Genre, series and edition").click();

async function lookUp(dialog: Locator, isbn: string) {
  await dialog
    .getByRole("searchbox", { name: "Title, author or ISBN" })
    .fill(isbn);
  await dialog.getByRole("button", { name: "Search", exact: true }).click();
}

/** The phone shows short labels on the segmented control. */
const borrowedChoice = (dialog: Locator) =>
  dialog.getByRole("radio", { name: /^Borrowed/ });
const readingListChoice = (dialog: Locator) =>
  dialog.getByRole("radio", { name: /reading list/i });

async function bookWithIsbn(page: Page, isbn: string) {
  const res = await page.request.get(`/api/v1/books?q=${isbn}`);
  const [item] = (await res.json()).items;
  return (await page.request.get(`/api/v1/books/${item.id}`)).json();
}

test("a French ISBN is looked up in the BnF", async ({ page }) => {
  await setupAdmin(page);
  const dialog = await openDialog(page);
  await lookUp(dialog, "2-07-289509-X");

  await expect(dialog).toContainText("L'anomalie");
  await expect(dialog).toContainText("Hervé Le Tellier");
  await expect(dialog).toContainText(
    "Gallimard · 2020 · Paperback · French · 332 pages",
  );
  await expect(dialog).toContainText(
    "Found on Bibliothèque nationale de France",
  );
});

test("adding a book by ISBN into the library", async ({ page }) => {
  await setupAdmin(page);
  await createLocation(page, "Home");
  const dialog = await openDialog(page);
  await expect(dialog.getByRole("tab", { name: "Search" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await lookUp(dialog, "978-0-14-032872-1");

  await expect(dialog).toContainText("Fantastic Mr. Fox");
  await expect(dialog).toContainText("Roald Dahl");
  await expect(dialog).toContainText("1988 · English · 96 pages");
  await expect(dialog).toContainText("Found on Open Library and Google Books");
  await dialog.getByLabel("Shelf").selectOption({ label: "Home" });
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog).toBeHidden();

  await expect(
    page.getByRole("link", { name: /Fantastic Mr\. Fox/ }),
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
  const dialog = await openDialog(page);
  await dialog.getByRole("tab", { name: "Enter by hand" }).click();
  await dialog.getByLabel("Title", { exact: true }).fill("Field Notes");

  await dialog.getByRole("button", { name: "New place…" }).click();
  const place = page.getByRole("dialog", { name: "Add a location" });
  await expect(place.getByLabel("Name")).toBeFocused();
  // Escape closes only the place's dialog, keeping what was entered.
  await page.keyboard.press("Escape");
  await expect(place).toBeHidden();
  await expect(dialog.getByLabel("Title", { exact: true })).toHaveValue(
    "Field Notes",
  );

  await dialog.getByRole("button", { name: "New place…" }).click();
  await place.getByLabel("Name").fill("Study");
  await place.getByRole("button", { name: "Add", exact: true }).click();
  await expect(place).toBeHidden();
  await expect(dialog.getByLabel("Shelf").locator("option:checked")).toHaveText(
    "Study",
  );
  await expect(dialog.getByLabel("Title", { exact: true })).toHaveValue(
    "Field Notes",
  );
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog).toBeHidden();

  const res = await page.request.get("/api/v1/books?q=Field%20Notes");
  const [item] = (await res.json()).items;
  const book = await (
    await page.request.get(`/api/v1/books/${item.id}`)
  ).json();
  expect(book.copies).toMatchObject([{ location: { path: ["Study"] } }]);

  // The next book goes to the same place.
  const next = await openDialog(page);
  await next.getByRole("tab", { name: "Enter by hand" }).click();
  await expect(next.getByLabel("Shelf").locator("option:checked")).toHaveText(
    "Study",
  );
});

test("the confirmation after adding opens the book", async ({ page }) => {
  await setupAdmin(page);
  const dialog = await openDialog(page);
  await lookUp(dialog, "9780140328721");
  await expect(dialog).toContainText("Fantastic Mr. Fox");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog).toBeHidden();

  await expect(toasts(page)).toContainText("Added “Fantastic Mr. Fox”");
  await toasts(page).getByRole("button", { name: "Open" }).click();
  const book = await bookWithIsbn(page, "9780140328721");
  await expect(page).toHaveURL(new RegExp(`/books/${book.id}$`));
  await expect(
    page.getByRole("heading", { name: "Fantastic Mr. Fox", level: 1 }),
  ).toBeVisible();
});

test("a book only the DNB knows arrives with its cover", async ({ page }) => {
  await setupAdmin(page);
  const dialog = await openDialog(page);
  await lookUp(dialog, dnbOnlyIsbn);
  await expect(dialog).toContainText("Der Teepalast");
  await expect(dialog).toContainText("Found on Deutsche Nationalbibliothek");
  // The DNB's cover service does not answer browsers: the server passes it on.
  await expect(
    dialog.locator('img[src^="/api/v1/metadata/cover"]'),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog).toBeHidden();

  const book = await bookWithIsbn(page, dnbOnlyIsbn);
  expect(book.sources).toEqual(["dnb"]);
  expect(book.coverUrl).not.toBeNull();
});

test("the cover chosen while adding is the added book's", async ({ page }) => {
  await setupAdmin(page);
  const dialog = await openDialog(page);
  await lookUp(dialog, editionsIsbn);
  await dialog.getByRole("button", { name: "Choose cover" }).click();
  const picker = page.getByRole("dialog", { name: "Choose cover" });
  const other = picker
    .getByRole("region", { name: "Other editions" })
    .getByRole("button")
    .first();
  const image = await other.locator("img").getAttribute("src");
  await other.click();
  await picker.getByRole("button", { name: "Use this cover" }).click();
  await expect(picker).toBeHidden();
  // The preview is the chosen one; the stub serves every cover alike.
  await expect(
    dialog.getByRole("button", { name: "Choose cover" }).locator("img"),
  ).toHaveAttribute("src", image ?? "");
  const request = page.waitForRequest(
    (sent) => sent.method() === "POST" && sent.url().endsWith("/api/v1/books"),
  );
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  expect((await request).postDataJSON().coverUrl).toBe(
    image?.replace(/-M\.jpg$/, "-L.jpg"),
  );
  await expect(dialog).toBeHidden();
  expect((await bookWithIsbn(page, editionsIsbn)).coverUrl).not.toBeNull();
});

test("adding and entering the next book twice", async ({ page }) => {
  await setupAdmin(page);
  await createLocation(page, "Home");
  const dialog = await openDialog(page);
  const isbn = dialog.getByRole("searchbox", {
    name: "Title, author or ISBN",
  });

  await lookUp(dialog, "9780140328721");
  await dialog.getByLabel("Shelf").selectOption({ label: "Home" });
  await dialog.getByRole("button", { name: "Add and enter next" }).click();
  await expect(dialog.getByRole("status")).toHaveText(
    "“Fantastic Mr. Fox” was added.",
  );
  await expect(isbn).toBeFocused();
  await expect(isbn).toHaveValue("");

  await lookUp(dialog, "9780547928227");
  await expect(dialog).toContainText("The Hobbit");
  await expect(dialog.getByLabel("Shelf").locator("option:checked")).toHaveText(
    "Home",
  );
  await dialog.getByRole("button", { name: "Add and enter next" }).click();
  await expect(dialog.getByRole("status")).toHaveText(
    "“The Hobbit” was added.",
  );
  await expect(isbn).toBeFocused();
  await expect(isbn).toHaveValue("");

  await page.keyboard.press("Escape");
  await expect(page.getByText("2 of 2 shown")).toBeVisible();
});

test("an ISBN no catalogue knows leads to manual entry", async ({ page }) => {
  await setupAdmin(page);
  const dialog = await openDialog(page);
  await lookUp(dialog, unknownIsbn);
  await expect(dialog.getByRole("alert")).toHaveText(
    "None of the catalogues knows this ISBN.",
  );
  await dialog.getByRole("button", { name: "Enter manually" }).click();

  await expect(
    dialog.getByRole("tab", { name: "Enter by hand" }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(dialog.getByRole("textbox", { name: "ISBN" })).toHaveValue(
    unknownIsbn,
  );
  await dialog.getByLabel("Title", { exact: true }).fill("Self-published");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("link", { name: /Self-published/ }),
  ).toBeVisible();
});

test("closing the form asks before it discards what was typed", async ({
  page,
}) => {
  await setupAdmin(page);
  const dialog = await openDialog(page);
  await dialog.getByRole("tab", { name: "Enter by hand" }).click();

  // Nothing typed yet: the X closes at once, and is named Close.
  const close = dialog.getByRole("button", { name: "Close" });
  await expect(close).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Cancel" })).toHaveCount(0);

  await dialog.getByLabel("Title", { exact: true }).fill("Half a title");
  const confirm = page.getByRole("dialog", { name: "Discard what you typed?" });

  await page.keyboard.press("Escape");
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Keep editing" }).click();
  await expect(confirm).toBeHidden();
  await expect(dialog.getByLabel("Title", { exact: true })).toHaveValue(
    "Half a title",
  );

  await close.click();
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Discard" }).click();
  await expect(dialog).toBeHidden();
  await expect(confirm).toBeHidden();
});

test("unreachable catalogues offer to try again or enter by hand", async ({
  page,
}) => {
  await setupAdmin(page);
  const dialog = await openDialog(page);
  await lookUp(dialog, unreachableIsbn);
  const message = dialog.getByText(
    "The catalogues cannot be reached right now.",
  );
  await expect(message).toBeVisible();
  await dialog.getByRole("button", { name: "Try again" }).click();
  await expect(message).toBeVisible();
  await dialog.getByRole("button", { name: "Enter manually" }).click();
  await expect(dialog.getByRole("textbox", { name: "ISBN" })).toHaveValue(
    unreachableIsbn,
  );
});

test("one catalogue that does not answer is not reported as not knowing the book", async ({
  page,
}) => {
  await setupAdmin(page);
  const dialog = await openDialog(page);
  await lookUp(dialog, partlyUnreachableIsbn);
  await expect(
    dialog.getByText("The catalogues cannot be reached right now."),
  ).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(dialog.getByText(/None of the catalogues/)).toBeHidden();
});

test("digits that are no ISBN are searched for as a title", async ({
  page,
}) => {
  await setupAdmin(page);
  const dialog = await openDialog(page);
  await lookUp(dialog, "9780140328722");
  await expect(
    dialog.getByRole("list", { name: "Search results" }),
  ).toContainText("Der Vorleser");
});

test("searching by title and adding a result", async ({ page }) => {
  await setupAdmin(page);
  await createBook(page, {
    title: "The Reader",
    isbns: ["9780375707971"],
    copy: {},
  });
  const dialog = await openDialog(page);
  await lookUp(dialog, "Der Vorleser");
  const results = dialog.getByRole("list", { name: "Search results" });
  await expect(results.getByRole("listitem")).toHaveCount(7);
  await expect(
    results.getByRole("button", { name: /ISBN 9780375707971/ }),
  ).toContainText("In your library");
  await expect(
    results.getByRole("button", { name: /ISBN 9783257229530/ }),
  ).not.toContainText("In your library");
  await results.getByRole("button").first().click();

  await expect(dialog).toContainText("Bernhard Schlink");
  await expect(dialog.getByRole("tablist")).toBeHidden();
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("link", { name: /Der Vorleser/ })).toBeVisible();
});

test("a result that is not the right book leads back and can be corrected", async ({
  page,
}) => {
  await setupAdmin(page);
  const dialog = await openDialog(page);
  await lookUp(dialog, "9780140328721");
  await dialog.getByRole("button", { name: "Not the right book?" }).click();

  const results = dialog.getByRole("list", { name: "Search results" });
  await expect(results.getByRole("listitem")).toHaveCount(1);
  await dialog.getByRole("button", { name: "Enter it by hand" }).click();
  await expect(dialog.getByLabel("Title", { exact: true })).toHaveValue(
    "Fantastic Mr. Fox",
  );
});

test("a book borrowed from a new person is a loan, not in the library", async ({
  page,
}) => {
  await setupAdmin(page);
  const dialog = await openDialog(page);
  await lookUp(dialog, "9780140328721");
  await borrowedChoice(dialog).check();
  await dialog.getByRole("button", { name: "New person" }).click();
  await dialog.getByLabel("Name of the new person").fill("Lena");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Your library is empty.")).toBeVisible();

  await page.goto("/loans");
  const borrowed = page.getByRole("region", { name: /^Borrowed/ });
  await expect(
    borrowed.getByRole("link", { name: "Fantastic Mr. Fox" }),
  ).toBeVisible();
  await expect(
    borrowed.getByText(/Lena/).filter({ visible: true }).first(),
  ).toBeVisible();
});

test("a book only on the reading list is in the wishlist", async ({
  page,
  isMobile,
}) => {
  await setupAdmin(page);
  const dialog = await openDialog(page);
  await lookUp(dialog, "9780140328721");
  await readingListChoice(dialog).check();
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Your library is empty.")).toBeVisible();

  await page.goto("/reading");
  if (isMobile) {
    await page
      .getByRole("group", { name: "Reading lists" })
      .getByRole("button", { name: "Want to read", exact: true })
      .click();
  }
  await expect(
    page
      .getByRole("region", { name: "Wishlist" })
      .getByRole("link", { name: /Fantastic Mr\. Fox/ }),
  ).toBeVisible();
});

test("the ISBN of a wishlist book moves it into the library", async ({
  page,
}) => {
  await setupAdmin(page);
  const res = await page.request.post("/api/v1/books", {
    data: {
      title: "Fantastic Mr Fox",
      isbns: ["9780140328721"],
      wantToRead: true,
    },
  });
  expect(res.status()).toBe(201);
  const dialog = await openDialog(page);
  await lookUp(dialog, "9780140328721");
  const known = dialog.getByRole("region", {
    name: "This book is already known",
  });
  await expect(known).toContainText("Fantastic Mr Fox");
  await expect(known).toContainText("Your status: Want to read");
  await dialog.getByRole("button", { name: "Add to this book" }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("link", { name: /Fantastic Mr Fox/ }),
  ).toBeVisible();
  await expect(page.getByText("1 of 1 shown")).toBeVisible();
});

test("an ISBN already in the library offers another copy", async ({ page }) => {
  await setupAdmin(page);
  const home = await createLocation(page, "Home");
  const book = await createBook(page, {
    title: "Fantastic Mr Fox",
    authors: ["Roald Dahl"],
    isbns: ["9780140328721"],
    copy: { locationId: home.id },
  });
  const dialog = await openDialog(page);
  await lookUp(dialog, "9780140328721");

  const prompt = dialog.getByRole("region", {
    name: "This book is already in your library",
  });
  await expect(prompt).toContainText("Fantastic Mr Fox");
  await expect(prompt).toContainText("Home");
  await dialog.getByRole("button", { name: "Add another copy" }).click();
  await expect(dialog).toBeHidden();
  const res = await page.request.get(`/api/v1/books/${book.id}`);
  expect((await res.json()).copies).toHaveLength(2);
});

test.describe("the same book under another ISBN", () => {
  async function findSameBook(page: Page) {
    await setupAdmin(page);
    const existing = await createBook(page, {
      title: "Der Vorleser",
      authors: ["Bernhard Schlink"],
      isbns: ["9783257073690"],
      copy: {},
    });
    const dialog = await openDialog(page);
    await lookUp(dialog, "9783257229530");
    const question = dialog.getByRole("region", { name: "Same book?" });
    await expect(question).toContainText("Der Vorleser");
    return { dialog, question, existing };
  }

  test("is added to that book", async ({ page }) => {
    const { dialog, existing } = await findSameBook(page);
    await dialog.getByRole("button", { name: "Add to that book" }).click();
    await expect(dialog).toBeHidden();
    const res = await page.request.get(`/api/v1/books/${existing.id}`);
    expect(await res.json()).toMatchObject({
      isbns: ["9783257073690", "9783257229530"],
      copies: [{}, {}],
    });
    await expect(page.getByText("1 of 1 shown")).toBeVisible();
  });

  test("is kept as a separate book", async ({ page }) => {
    const { dialog, question } = await findSameBook(page);
    await question
      .getByRole("radio", { name: "Keep as a separate book" })
      .check();
    await dialog.getByRole("button", { name: "Add", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("2 of 2 shown")).toBeVisible();
  });
});

test("the own parameter preselects the ownership", async ({ page }) => {
  await setupAdmin(page);
  let dialog = await openDialog(page, "&own=borrowed");
  await lookUp(dialog, "9780140328721");
  await expect(borrowedChoice(dialog)).toBeChecked();

  dialog = await openDialog(page, "&own=reading-list");
  await lookUp(dialog, "9780140328721");
  await expect(readingListChoice(dialog)).toBeChecked();

  dialog = await openDialog(page);
  await lookUp(dialog, "9780140328721");
  await expect(
    dialog.getByRole("radio", { name: "In our library" }),
  ).toBeChecked();
});

test("choosing Borrowed says what becomes of a borrowed book", async ({
  page,
}) => {
  await setupAdmin(page);
  const dialog = await openDialog(page);
  await lookUp(dialog, "9780140328721");
  const hint = dialog.getByText("Borrowed books are not part of your library.");
  await expect(borrowedChoice(dialog)).not.toBeChecked();
  await expect(hint).toHaveCount(0);

  await borrowedChoice(dialog).check();
  await expect(hint).toBeVisible();
});

test("the loans page opens the dialog for a borrowed book", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/loans");
  await page
    .getByRole("link", { name: /^(Add a borrowed book|Add)$/ })
    .filter({ visible: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "Add a book" });
  await lookUp(dialog, "9780140328721");
  await expect(borrowedChoice(dialog)).toBeChecked();
});

test("adding a book by ISBN in German", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("language", "de"));
  await setupAdmin(page);
  await page.goto("/library?add=true");
  const dialog = page.getByRole("dialog", { name: "Buch hinzufügen" });
  await expect(dialog.getByRole("tab", { name: "Suchen" })).toBeVisible();
  await dialog
    .getByRole("searchbox", { name: "Titel, Autor oder ISBN" })
    .fill("3-257-22953-4");
  await dialog.getByRole("button", { name: "Suchen", exact: true }).click();
  await expect(dialog).toContainText(
    "Diogenes · 1997 · Taschenbuch · Deutsch · 206 Seiten",
  );
  await expect(dialog).toContainText(
    "Gefunden in: Deutsche Nationalbibliothek und Google Books",
  );
  await dialog.getByRole("button", { name: "Hinzufügen und nächstes" }).click();
  await expect(dialog.getByRole("status")).toHaveText(
    "„Der Vorleser“ wurde hinzugefügt.",
  );
});

// 9783150000014 is a recorded-style entry of Open Library alone, stating the
// series "Reclams Universal Bibliothek", number 1.
test("a series the library lacks is suggested, not filled in", async ({
  page,
}) => {
  await setupAdmin(page);
  const dialog = await openDialog(page);
  await lookUp(dialog, "9783150000014");
  await expect(dialog).toContainText("Die Leiden des jungen Werther");

  // The details are open, since there is a suggestion to take.
  const series = dialog.getByRole("combobox", { name: "Series" });
  await expect(series).toBeVisible();
  await expect(series).toHaveValue("");
  await expect(dialog.getByLabel("Number")).toBeDisabled();
  await dialog
    .getByRole("button", { name: "Reclams Universal Bibliothek" })
    .click();

  await expect(series).toHaveValue("Reclams Universal Bibliothek");
  await expect(dialog.getByLabel("Number")).toHaveValue("1");
  await expect(
    dialog.getByRole("button", { name: "Reclams Universal Bibliothek" }),
  ).toBeHidden();
});

test("a held book with the same title and author is marked in the results", async ({
  page,
}) => {
  await setupAdmin(page);
  await createBook(page, {
    title: "Der Vorleser",
    authors: ["Bernhard Schlink"],
    copy: {},
  });
  const dialog = await openDialog(page);
  await lookUp(dialog, "Der Vorleser");
  const results = dialog.getByRole("list", { name: "Search results" });
  await expect(
    results.getByRole("button", { name: /ISBN 9783257229530/ }),
  ).toContainText("In your library");
});

test("a series the library has is filled in", async ({ page }) => {
  await setupAdmin(page);
  const created = await page.request.post("/api/v1/series", {
    data: { name: "Reclams Universal Bibliothek" },
  });
  expect(created.status()).toBe(201);
  const dialog = await openDialog(page);
  await lookUp(dialog, "9783150000014");
  await expect(dialog).toContainText("Die Leiden des jungen Werther");

  await expect(dialog).toContainText("Reclams Universal Bibliothek #1");
  await openDetails(dialog);
  await expect(dialog.getByRole("combobox", { name: "Series" })).toHaveValue(
    "Reclams Universal Bibliothek",
  );
  await expect(dialog.getByLabel("Number")).toHaveValue("1");
  await expect(dialog.getByText("Suggested:")).toBeHidden();
});

test("a refused cover leaves the added book and says so", async ({ page }) => {
  await setupAdmin(page);
  const dialog = await openDialog(page);
  await dialog.getByRole("tab", { name: "Enter by hand" }).click();
  await dialog.getByLabel("Title", { exact: true }).fill("Cover Trouble");
  // The form itself refuses a file that is no image, so the server's refusal
  // of a picture the browser can show is answered here.
  await page.route("**/api/v1/books/*/cover", (route) =>
    route.request().method() === "PUT"
      ? route.fulfill({
          status: 400,
          contentType: "application/json",
          body: JSON.stringify({
            error: {
              code: "invalid_image",
              message: "The cover is not an image",
            },
          }),
        })
      : route.fallback(),
  );
  await dialog.getByLabel(/cover/i).setInputFiles({
    name: "cover.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==",
      "base64",
    ),
  });
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog).toBeHidden();

  await expect(toasts(page)).toContainText(
    "“Cover Trouble” was added, but its cover could not be saved. This file is not an image we can read.",
  );
  const res = await page.request.get("/api/v1/books?q=Cover Trouble");
  expect((await res.json()).items).toHaveLength(1);
});

test("closing the dialog opened through the address returns focus to the Add book control", async ({
  page,
}) => {
  await setupAdmin(page);
  const dialog = await openDialog(page);
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("link", { name: "Add book", exact: true }),
  ).toBeFocused();
});

test("discarding typed input also returns focus to the Add book control", async ({
  page,
}) => {
  await setupAdmin(page);
  const dialog = await openDialog(page);
  await dialog
    .getByRole("searchbox", { name: "Title, author or ISBN" })
    .fill("978");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Discard" }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("link", { name: "Add book", exact: true }),
  ).toBeFocused();
});
