import { createBook, createCopy, createLocation } from "../catalogue.ts";
import { expect, openBookAction, setupAdmin, test } from "../fixtures.ts";
import { lendCopy } from "../loans.ts";
import { dnbOnlyIsbn, unknownIsbn } from "../metadata-stub.ts";
import { addProgress, setStatus, today } from "../reading.ts";
import { dismissToast, toasts } from "../toast.ts";

test.describe("looking for a cover", () => {
  test("finds one and shows it on the page and in the library", async ({
    page,
  }) => {
    await setupAdmin(page);
    const book = await createBook(page, {
      title: "Der Teepalast",
      isbns: [dnbOnlyIsbn],
      copy: {},
    });
    await page.route("**/cover/lookup", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      await route.continue();
    });
    await page.goto(`/books/${book.id}`);
    const button = page.getByRole("button", { name: "Look for a cover" });
    await button.click();
    await expect(button).toBeDisabled();
    await expect(button).toBeHidden();
    const cover = `img[src^="/api/v1/books/${book.id}/cover"]`;
    await expect(page.locator(cover)).toBeVisible();

    await page
      .getByRole("link", { name: "Library", exact: true })
      .filter({ visible: true })
      .first()
      .click();
    await expect(
      page.getByRole("link", { name: /Der Teepalast/ }).locator(cover),
    ).toBeVisible();
  });

  test("says so when no catalogue has one", async ({ page }) => {
    await setupAdmin(page);
    const book = await createBook(page, {
      title: "Codex",
      isbns: [unknownIsbn],
      copy: {},
    });
    await page.goto(`/books/${book.id}`);
    await page.getByRole("button", { name: "Look for a cover" }).click();
    await expect(page.getByText("No cover found.")).toBeVisible();
  });

  test("is not offered without an ISBN", async ({ page }) => {
    await setupAdmin(page);
    const book = await createBook(page, { title: "Notes", copy: {} });
    await page.goto(`/books/${book.id}`);
    await expect(page.getByRole("heading", { name: "Notes" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Look for a cover" }),
    ).toHaveCount(0);
  });
});

test("moving a copy to another location", async ({ page }) => {
  await setupAdmin(page);
  const home = await createLocation(page, "Home");
  const shelf = await createLocation(page, "Shelf A", home.id);
  await createLocation(page, "Lake house");
  const book = await createBook(page, {
    title: "Dune",
    authors: ["Frank Herbert"],
    copy: { locationId: shelf.id, format: "paperback" },
  });
  await page.goto(`/books/${book.id}`);
  await expect(page.getByRole("heading", { name: "Dune" })).toBeVisible();
  const copies = page.getByRole("region", { name: "Copies" });
  await expect(copies.getByText("Home › Shelf A")).toBeVisible();

  await copies.getByRole("button", { name: "Move", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Move this copy" });
  await dialog.getByLabel("Location").selectOption({ label: "Lake house" });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(copies.getByText("Lake house")).toBeVisible();
  await expect(copies.getByText("Home › Shelf A")).toHaveCount(0);
});

test("a cancelled move starts again from the copy's location", async ({
  page,
}) => {
  await setupAdmin(page);
  const home = await createLocation(page, "Home");
  const shelf = await createLocation(page, "Shelf A", home.id);
  await createLocation(page, "Lake house");
  const book = await createBook(page, {
    title: "Dune",
    copy: { locationId: shelf.id },
  });
  await page.goto(`/books/${book.id}`);
  const copies = page.getByRole("region", { name: "Copies" });
  await copies.getByRole("button", { name: "Move", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Move this copy" });
  await dialog.getByLabel("Location").selectOption({ label: "Lake house" });
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();

  await copies.getByRole("button", { name: "Move", exact: true }).click();
  await expect(
    page
      .getByRole("dialog", { name: "Move this copy" })
      .getByLabel("Location")
      .locator("option:checked"),
  ).toHaveText("Home › Shelf A");
});

test("moving a copy to a new place inside a room", async ({ page }) => {
  await setupAdmin(page);
  await createLocation(page, "Room");
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  const copies = page.getByRole("region", { name: "Copies" });
  await copies.getByRole("button", { name: "Move", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Move this copy" });

  await dialog.getByRole("button", { name: "New place…" }).click();
  const place = page.getByRole("dialog", { name: "Add a location" });
  await place.getByLabel("Name").fill("New shelf");
  await place.getByLabel("Inside").selectOption({ label: "Room" });
  await place.getByRole("button", { name: "Add", exact: true }).click();
  await expect(place).toBeHidden();
  await expect(
    dialog.getByLabel("Location").locator("option:checked"),
  ).toHaveText("Room › New shelf");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(copies.getByText("Room › New shelf")).toBeVisible();
});

test("removing the last copy of a book without history deletes it", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto("/library");
  await page.getByRole("link", { name: /Dune/ }).click();

  await page
    .getByRole("region", { name: "Copies" })
    .getByRole("button", { name: "Remove" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Remove this copy?" });
  await expect(dialog).toContainText("It is the last copy");
  const confirm = dialog.getByRole("button", { name: "Remove copy" });
  await expect(confirm).toHaveClass(/bg-danger/);
  await confirm.click();

  await expect(page).toHaveURL(/\/library$/);
  await expect(page.getByText("Your library is empty.")).toBeVisible();
  await expect(toasts(page)).toContainText("Removed “Dune” from the library");
  const res = await page.request.get(`/api/v1/books/${book.id}`);
  expect(res.status()).toBe(404);
});

test("removing the last copy says that the book stays when another was added since", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await setStatus(page.request, book.id, "abandoned");
  await page.goto(`/books/${book.id}`);
  const remove = page
    .getByRole("region", { name: "Copies" })
    .getByRole("button", { name: "Remove" });
  await remove.click();
  const dialog = page.getByRole("dialog", { name: "Remove this copy?" });
  await expect(dialog).toContainText("It is the last copy");
  await createCopy(page, book.id);
  await dialog.getByRole("button", { name: "Remove copy" }).click();
  await expect(toasts(page)).toContainText(
    "“Dune” stays in the library because it was modified in the meantime.",
  );
  await expect(dialog).toBeHidden();
  await expect(remove).toHaveCount(1);
  await dismissToast(page);

  // Now it stays in the reading history only.
  await remove.click();
  await dialog.getByRole("button", { name: "Remove copy" }).click();
  await expect(toasts(page)).toContainText("Copy removed");
});

test("entering a taken ISBN by hand refuses it and links to that book", async ({
  page,
}) => {
  await setupAdmin(page);
  const home = await createLocation(page, "Home");
  const book = await createBook(page, {
    title: "The Name of the Rose",
    authors: ["Umberto Eco"],
    isbns: ["9780156001311"],
    copy: { locationId: home.id },
  });
  await page.goto("/library");
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Add book" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Add a book" });
  await dialog.getByRole("tab", { name: "Enter by hand" }).click();
  await dialog.getByLabel("Title", { exact: true }).fill("Name of the Rose");
  await dialog.getByRole("textbox", { name: "ISBN" }).fill("0-15-600131-4");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();

  await expect(
    dialog.getByText("Another book already has this ISBN."),
  ).toBeVisible();
  await dialog.getByRole("link", { name: "Open that book" }).click();
  await expect(page).toHaveURL(new RegExp(`/books/${book.id}$`));
});

test("a publication year beyond next year is not accepted by hand", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/library");
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Add book" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Add a book" });
  await dialog.getByRole("tab", { name: "Enter by hand" }).click();
  await dialog.getByLabel("Title", { exact: true }).fill("Far future");
  const year = dialog.getByLabel("Year");
  await year.fill("9999");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();

  await expect(year).toHaveJSProperty("validity.rangeOverflow", true);
  await expect(dialog).toBeVisible();
});

test("a matched book can be skipped while adding several", async ({ page }) => {
  await setupAdmin(page);
  await createBook(page, {
    title: "Fantastic Mr. Fox",
    isbns: ["9780140328721"],
    copy: {},
  });
  await page.goto("/library?add=true");
  const dialog = page.getByRole("dialog", { name: "Add a book" });
  await dialog
    .getByRole("searchbox", { name: "Title, author or ISBN" })
    .fill("9780547928227");
  await dialog.getByRole("button", { name: "Search", exact: true }).click();
  await dialog.getByRole("button", { name: "Add and enter next" }).click();
  await expect(dialog.getByRole("status")).toHaveText(
    "“The Hobbit” was added.",
  );

  await dialog
    .getByRole("searchbox", { name: "Title, author or ISBN" })
    .fill("9780140328721");
  await dialog.getByRole("button", { name: "Search", exact: true }).click();
  await expect(
    dialog.getByRole("region", {
      name: "This book is already in your library",
    }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Skip" }).click();

  const field = dialog.getByRole("searchbox", {
    name: "Title, author or ISBN",
  });
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(page.getByText("2 of 2 shown")).toBeVisible();
});

test("the book page names the book's language", async ({ page }) => {
  await setupAdmin(page);
  const known = await createBook(page, {
    title: "Middlemarch",
    publishedYear: 1983,
    pageCount: 536,
    language: "en",
    copy: {},
  });
  await page.goto(`/books/${known.id}`);
  await expect(page.getByText("1983 · 536 pages · English")).toBeVisible();

  const unknown = await createBook(page, {
    title: "Codex",
    language: "xx",
    copy: {},
  });
  await page.goto(`/books/${unknown.id}`);
  await expect(page.getByText("xx", { exact: true })).toBeVisible();
});

test("editing the page count below the logged progress says how far it is", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Middlemarch",
    pageCount: 536,
    copy: {},
  });
  await setStatus(page.request, book.id, "reading");
  await addProgress(page.request, book.id, today(), 200);
  await page.goto(`/books/${book.id}`);
  await openBookAction(page, "Edit details");
  const dialog = page.getByRole("dialog", { name: "Edit details" });
  await dialog.getByLabel("Pages").fill("100");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(
    dialog.getByText(
      "Progress is logged up to page 200, so the book needs at least 200 pages.",
    ),
  ).toBeVisible();
});

test("a book's length is asked for only once wanted", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  await openBookAction(page, "Edit details");
  const dialog = page.getByRole("dialog", { name: "Edit details" });
  await expect(dialog.getByLabel("Title", { exact: true })).toHaveValue("Dune");
  await expect(dialog.getByRole("group", { name: "Length" })).toHaveCount(0);
  await expect(dialog.getByLabel("Hours")).toHaveCount(0);

  await dialog.getByRole("button", { name: "Add listening length" }).click();
  const length = dialog.getByRole("group", { name: "Length" });
  await expect(length.getByLabel("Hours")).toBeFocused();
  await expect(
    dialog.getByText("For an audiobook you listen to outside Hootshelf."),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Add listening length" }),
  ).toHaveCount(0);
});

test("a book's length is set, shown and cleared", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  await openBookAction(page, "Edit details");
  const dialog = page.getByRole("dialog", { name: "Edit details" });
  await dialog.getByRole("button", { name: "Add listening length" }).click();
  const length = dialog.getByRole("group", { name: "Length" });
  await length.getByLabel("Hours").fill("10");
  await length.getByLabel("Minutes").fill("5");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("img", { name: "10 h 5 min to listen to" }),
  ).toBeVisible();

  await openBookAction(page, "Edit details");
  await expect(length.getByLabel("Hours")).toHaveValue("10");
  await expect(length.getByLabel("Minutes")).toHaveValue("5");
  await length.getByLabel("Hours").fill("");
  await length.getByLabel("Minutes").fill("");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("img", { name: /to listen to/ })).toHaveCount(0);
});

test("a cover file that is not an image is refused when chosen", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  await openBookAction(page, "Edit details");
  const dialog = page.getByRole("dialog", { name: "Edit details" });
  await dialog.getByLabel("Cover image").setInputFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("not a picture"),
  });
  await expect(
    dialog.getByText("This file is not an image we can read."),
  ).toBeVisible();
  await expect(dialog.getByLabel("Cover image")).toHaveValue("");
  await expect(dialog.getByLabel("Cover image")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(dialog.getByText("No file chosen")).toBeVisible();
});

test("a chosen cover image is previewed in the form", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  await openBookAction(page, "Edit details");
  const dialog = page.getByRole("dialog", { name: "Edit details" });
  // A 1 x 1 PNG.
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==",
    "base64",
  );
  await dialog.getByLabel("Cover image").setInputFiles({
    name: "cover.png",
    mimeType: "image/png",
    buffer: png,
  });
  await expect(dialog.locator('img[src^="blob:"]')).toBeVisible();
  await expect(dialog.getByText("cover.png")).toBeVisible();
  await expect(
    dialog.getByText("This file is not an image we can read."),
  ).toHaveCount(0);
});

test("a book's language is picked by name", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Der Zauberberg",
    language: "de",
    copy: {},
  });
  await page.goto(`/books/${book.id}`);
  await openBookAction(page, "Edit details");
  const dialog = page.getByRole("dialog", { name: "Edit details" });
  const language = dialog.getByRole("combobox", { name: "Language" });
  await expect(language.locator("option:checked")).toHaveText("German");
  await language.selectOption({ label: "French" });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("French", { exact: true })).toBeVisible();
  const saved = await page.request.get(`/api/v1/books/${book.id}`);
  expect((await saved.json()).language).toBe("fr");

  await openBookAction(page, "Edit details");
  await language.selectOption({ label: "Other…" });
  const code = dialog.getByRole("textbox", { name: "Language code" });
  await expect(code).toBeFocused();
  await code.fill("ca");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Catalan", { exact: true })).toBeVisible();

  // Not in the list, so it comes back as an option of its own.
  await openBookAction(page, "Edit details");
  await expect(language.locator("option:checked")).toHaveText("Catalan");
});

test("a book's language outside the list is kept", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Heidi",
    language: "gsw",
    copy: {},
  });
  await page.goto(`/books/${book.id}`);
  await openBookAction(page, "Edit details");
  const dialog = page.getByRole("dialog", { name: "Edit details" });
  const language = dialog.getByRole("combobox", { name: "Language" });
  await expect(language).toHaveValue("gsw");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  const saved = await page.request.get(`/api/v1/books/${book.id}`);
  expect((await saved.json()).language).toBe("gsw");
});

test("at phone width, Edit opens a menu of the book's edits", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "the menu is the phone's");
  await setupAdmin(page);
  const withIsbn = await createBook(page, {
    title: "Der Teepalast",
    isbns: [dnbOnlyIsbn],
    copy: {},
  });
  const withoutIsbn = await createBook(page, { title: "Notes", copy: {} });

  await page.goto(`/books/${withIsbn.id}`);
  const edit = page.getByRole("button", { name: "Edit", exact: true });
  await edit.click();
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem")).toHaveText([
    "Edit details",
    "Remove from library…",
  ]);
  await menu.getByRole("menuitem", { name: "Edit details" }).click();
  const details = page.getByRole("dialog", { name: "Edit details" });
  await expect(details.getByLabel("Title", { exact: true })).toHaveValue(
    "Der Teepalast",
  );
  await page.keyboard.press("Escape");
  await expect(details).toBeHidden();

  await edit.click();
  await menu.getByRole("menuitem", { name: "Edit details" }).click();
  const load = details.getByRole("button", {
    name: "Load details from the catalogue",
  });
  await load.click();
  const update = page.getByRole("dialog", {
    name: "Load details from the catalogue?",
  });
  await expect(update).toContainText("will be replaced");
  await update.getByRole("button", { name: "Cancel" }).click();
  await expect(update).toBeHidden();
  // Only the confirmation closes; the form stays.
  await expect(details).toBeVisible();
  await page.keyboard.press("Escape");

  await page.goto(`/books/${withoutIsbn.id}`);
  await expect(page.getByRole("heading", { name: "Notes" })).toBeVisible();
  await edit.click();
  await expect(menu.getByRole("menuitem")).toHaveText([
    "Edit details",
    "Remove from library…",
  ]);
  await menu.getByRole("menuitem", { name: "Edit details" }).click();
  await expect(details).toBeVisible();
  await expect(load).toHaveCount(0);
});

test("Escape closes a question over the edit form as soon as it has focus, keeping the form", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Der Teepalast",
    isbns: [dnbOnlyIsbn],
    copy: {},
  });
  await page.goto(`/books/${book.id}`);
  await openBookAction(page, "Edit details");
  const details = page.getByRole("dialog", { name: "Edit details" });
  const title = details.getByLabel("Title", { exact: true });
  await title.fill("Half a title");

  await details
    .getByRole("button", { name: "Load details from the catalogue" })
    .focus();
  // A real key press only sometimes arrives before Radix has handed Escape on
  // to the new dialog, a few milliseconds after its focus.
  await page.evaluate(() =>
    document.addEventListener(
      "focusin",
      ({ target }) =>
        queueMicrotask(() =>
          target?.dispatchEvent(
            new KeyboardEvent("keydown", {
              key: "Escape",
              bubbles: true,
              cancelable: true,
            }),
          ),
        ),
      { once: true },
    ),
  );
  await page.keyboard.press("Enter");

  await expect(
    page.getByRole("dialog", { name: "Load details from the catalogue?" }),
  ).toBeHidden();
  await expect(title).toHaveValue("Half a title");
});

test("a book leaves the library with all its copies in one step", async ({
  page,
}) => {
  await setupAdmin(page);
  const dune = await createBook(page, { title: "Dune", copy: {} });
  await createCopy(page, dune.id);
  const emma = await createBook(page, { title: "Emma", copy: {} });
  await lendCopy(page, emma.copies[0]?.id ?? "", { name: "Lena" });

  await page.goto(`/books/${emma.id}`);
  await openBookAction(page, "Remove from library…");
  let dialog = page.getByRole("dialog", {
    name: "Remove this book from the library?",
  });
  await dialog.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(dialog.getByRole("alert")).toHaveText(
    "“Emma” is lent out. It can be removed once it is back.",
  );
  await page.keyboard.press("Escape");

  await page.goto(`/books/${dune.id}`);
  await openBookAction(page, "Remove from library…");
  dialog = page.getByRole("dialog", {
    name: "Remove this book from the library?",
  });
  await expect(dialog).toContainText(
    "Removes 1 book from the library. Also removed: 2 copies.",
  );
  await expect(dialog).toContainText("Reading histories are kept");
  await dialog.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(toasts(page)).toContainText("Removed 1 book from the library.");
  await expect(page).toHaveURL(/\/library/);
  const books = page.getByRole("list", { name: "Books" }).getByRole("listitem");
  await expect(books).toHaveCount(1);
  await expect(books).toContainText(["Emma"]);
});

test("a copy added while the removal is confirmed keeps the book", async ({
  page,
}) => {
  await setupAdmin(page);
  const dune = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${dune.id}`);
  await openBookAction(page, "Remove from library…");
  const dialog = page.getByRole("dialog", {
    name: "Remove this book from the library?",
  });
  await expect(dialog).toContainText("Also removed: 1 copy.");
  await createCopy(page, dune.id);
  await dialog.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(toasts(page)).toContainText(
    /^“Dune” stays in the library because it was modified in the meantime\./,
  );
  await expect(page).toHaveURL(/\/library/);
  await expect(
    page.getByRole("list", { name: "Books" }).getByRole("listitem"),
  ).toContainText(["Dune"]);
});
