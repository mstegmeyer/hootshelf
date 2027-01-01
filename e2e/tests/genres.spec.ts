import type { Page } from "@playwright/test";
import { createBook } from "../catalogue.ts";
import {
  december,
  editDetails,
  expect,
  openSettings,
  setupAdmin,
  stopClock,
  test,
} from "../fixtures.ts";
import { choose, filterByGenre } from "../pick.ts";
import { finishBook } from "../reading.ts";
import { dismissToast } from "../toast.ts";

// In the metadata stub, 9783897484832 is "Kochen mit Bibi Blocksberg": the
// DNB calls it a cookbook ("Kochbuch") bound in boards ("Pp.").
const cookbookIsbn = "9783897484832";

async function genreId(page: Page, key: string) {
  const res = await page.request.get("/api/v1/genres");
  const { items } = await res.json();
  return items.find((g: { key: string }) => g.key === key).id as string;
}

const group = (page: Page) => page.getByRole("group", { name: "Genres" });

async function bookGenre(page: Page, bookId: string) {
  const res = await page.request.get(`/api/v1/books/${bookId}`);
  return (await res.json()).genre;
}

test("adding, renaming and deleting genres", async ({ page }) => {
  await setupAdmin(page);
  const crime = await genreId(page, "crime");
  await createBook(page, { title: "Dune", copy: {} });
  const book = await createBook(page, { title: "Verblendung", copy: {} });
  await page.request.patch(`/api/v1/books/${book.id}`, {
    data: { genreId: crime },
  });

  await page.goto("/library");
  await openSettings(page, "Genres");
  const list = group(page);
  // Those that books have first, then the others, each by name.
  const rows = list.getByRole("listitem");
  await expect(rows.first()).toContainText("Crime");
  await expect(rows.nth(1)).toContainText("Art & photography");
  await expect(
    list.getByRole("heading", { name: "Not used yet" }),
  ).toBeVisible();
  await expect(page.getByText("1 book has no genre yet.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Show them" })).toHaveAttribute(
    "href",
    "/library?genre=none",
  );

  // The second name is not lost while the first is sent.
  const sent: string[] = [];
  const first = Promise.withResolvers<void>();
  await page.route("**/api/v1/genres", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    sent.push(route.request().postDataJSON().name);
    if (sent.length === 1) await first.promise;
    await route.continue();
  });
  const field = page.getByRole("textbox", { name: "New genre" });
  await field.fill("Cozy mystery");
  await field.press("Enter");
  await expect(field).toHaveValue("");
  await field.fill("Sea stories");
  await field.press("Enter");
  await expect(field).toHaveValue("");
  await expect(field).toBeFocused();
  first.resolve();
  await expect(list.getByRole("listitem")).toHaveCount(26);
  await page.unroute("**/api/v1/genres");
  expect(sent).toEqual(["Cozy mystery", "Sea stories"]);
  await expect(
    page.locator("[aria-live]").filter({ hasText: "Sea stories added" }),
  ).toBeAttached();

  await field.fill("cozy MYSTERY");
  await field.press("Enter");
  await expect(
    page.getByText("There is already a genre with this name."),
  ).toBeVisible();
  await expect(field).toHaveValue("cozy MYSTERY");
  await field.fill("");

  await list.getByRole("button", { name: "Crime, rename" }).click();
  const name = list.getByRole("textbox", { name: "Rename Crime" });
  await name.fill("Sea stories");
  await name.press("Enter");
  await expect(list).toContainText("There is already a genre with this name.");
  await name.fill("Krimi");
  await name.press("Enter");
  await expect(
    list.getByRole("button", { name: "Krimi, rename" }),
  ).toBeFocused();

  await list.getByRole("link", { name: "1 book: Krimi" }).click();
  await expect(page).toHaveURL(`/library?genre=${crime}`);
  await expect(
    page.getByRole("list", { name: "Books" }).getByRole("listitem"),
  ).toHaveCount(1);
  await page.goBack();

  await list.getByRole("button", { name: "Delete genre: Krimi" }).click();
  await expect(list.getByText("Krimi deleted")).toBeVisible();
  // The book keeps the genre until the deletion is sent, here by leaving.
  expect(await bookGenre(page, book.id)).toMatchObject({ name: "Krimi" });
  await page.goto("about:blank");
  await expect.poll(() => bookGenre(page, book.id)).toBeNull();
});

test("a genre deleted elsewhere meanwhile takes the Library's filter with it", async ({
  page,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  const crime = await genreId(page, "crime");
  await page.goto(`/library?genre=${crime}`);
  await openSettings(page, "Genres");
  await group(page)
    .getByRole("button", { name: "Delete genre: Crime" })
    .click();
  await page.request.delete(`/api/v1/genres/${crime}`);
  // Back over the settings to the filtered Library.
  await page.goBack();
  await page.goBack();
  await expect(page).toHaveURL(`/library?genre=${crime}`);
  await page.clock.fastForward(10_000);
  await expect(page).toHaveURL("/library");
  await expect(page.getByText(/could not be deleted/)).toHaveCount(0);
});

test("a genre is made where a book needs it", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  await editDetails(page);
  const edit = page.getByRole("dialog", { name: "Edit details" });
  const genre = edit.getByLabel("Genre");
  const search = page.getByRole("combobox", { name: "Find a genre" });

  // Closed before it was made, it is not chosen.
  const first = Promise.withResolvers<void>();
  await page.route("**/api/v1/genres", async (route) => {
    if (route.request().method() === "POST") await first.promise;
    await route.continue();
  });
  await genre.click();
  await search.fill("Westerns");
  const answered = page.waitForResponse(
    (res) => res.request().method() === "POST",
  );
  await page.getByRole("option", { name: "Add “Westerns”" }).click();
  await search.press("Escape");
  await expect(search).toBeHidden();
  first.resolve();
  await answered;
  await expect(genre).toHaveText("No genre");

  await genre.click();
  await search.fill("Space opera");
  await search.press("Enter");
  await expect(genre).toHaveText("Space opera");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit).toBeHidden();
  await expect(page.getByRole("region", { name: "Details" })).toContainText(
    "Space opera",
  );
});

test("a genre that got a book elsewhere meanwhile moves up", async ({
  page,
}) => {
  await setupAdmin(page);
  const crime = await genreId(page, "crime");
  await page.goto("/settings/genres");
  const rows = group(page).getByRole("listitem");
  await expect(rows.first()).toContainText("Art & photography");
  const tabs = page.getByRole("navigation", { name: "Settings" });
  await tabs.getByRole("link", { name: "You" }).click();
  await expect(group(page)).toHaveCount(0);
  const book = await createBook(page, { title: "Verblendung", copy: {} });
  await page.request.patch(`/api/v1/books/${book.id}`, {
    data: { genreId: crime },
  });
  await tabs.getByRole("link", { name: "Genres" }).click();
  await expect(rows.first()).toContainText("Crime");
});

test("of two names made in a row for a book, the later one is chosen", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  await editDetails(page);
  const genre = page
    .getByRole("dialog", { name: "Edit details" })
    .getByLabel("Genre");
  const search = page.getByRole("combobox", { name: "Find a genre" });
  const first = Promise.withResolvers<void>();
  let posts = 0;
  await page.route("**/api/v1/genres", async (route) => {
    if (route.request().method() === "POST" && ++posts === 1) {
      await first.promise;
    }
    await route.continue();
  });
  await genre.click();
  await search.fill("Westerns");
  await search.press("Enter");
  await search.fill("Sagas");
  await search.press("Enter");
  await expect(genre).toHaveText("Sagas");
  first.resolve();
});

test("a built-in genre is found by its name in another language", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  await editDetails(page);
  await page
    .getByRole("dialog", { name: "Edit details" })
    .getByLabel("Genre")
    .click();
  await page.getByRole("combobox", { name: "Find a genre" }).fill("krimi");
  await expect(page.getByRole("option")).toHaveText(["Crime"]);
});

test("adding or renaming after the session ended leads to signing in", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/settings/genres");
  await group(page).getByRole("button", { name: "Crime, rename" }).click();
  const name = group(page).getByRole("textbox", { name: "Rename Crime" });
  await page.context().clearCookies();
  await name.fill("Krimis");
  await name.press("Enter");
  await expect(page).toHaveURL(/\/login/);
});

test("choosing a genre when adding by hand, and changing it", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/library?add=true");
  const dialog = page.getByRole("dialog", { name: "Add a book" });
  await dialog.getByRole("tab", { name: "Enter by hand" }).click();
  await dialog.getByLabel("Title", { exact: true }).fill("Dune");
  const genre = dialog.getByLabel("Genre");
  await expect(genre).toHaveText("No genre");
  // A few letters find it.
  await genre.click();
  const search = page.getByRole("combobox", { name: "Find a genre" });
  await search.fill("sci");
  await expect(page.getByRole("option")).toHaveText([
    "Science & nature",
    "Science fiction",
    "Add “sci”",
  ]);
  await search.fill("science f");
  await search.press("Enter");
  await expect(genre).toHaveText("Science fiction");

  const formats = dialog.getByRole("group", { name: "Format" });
  const paperback = formats.getByRole("button", { name: "Paperback" });
  const hardcover = formats.getByRole("button", { name: "Hardcover" });
  await paperback.click();
  await expect(paperback).toHaveAttribute("aria-pressed", "true");
  // Pressed again, it is not specified.
  await paperback.click();
  await expect(paperback).toHaveAttribute("aria-pressed", "false");
  await hardcover.click();
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog).toBeHidden();
  await dismissToast(page);

  await page.getByRole("link", { name: /Dune/ }).click();
  const details = page.getByRole("region", { name: "Details" });
  await expect(details).toContainText("Science fiction");
  await expect(
    page.getByRole("region", { name: "Copies and files" }),
  ).toContainText("Hardcover");

  await editDetails(page);
  const edit = page.getByRole("dialog", { name: "Edit details" });
  await expect(edit.getByLabel("Genre")).toHaveText("Science fiction");
  await choose(edit.getByLabel("Genre"), "Fantasy");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit).toBeHidden();
  await expect(details).toContainText("Fantasy");
});

test("an ISBN lookup prefills the genre and the format", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/library?add=true");
  const dialog = page.getByRole("dialog", { name: "Add a book" });
  await dialog
    .getByRole("searchbox", { name: "Title, author or ISBN" })
    .fill(cookbookIsbn);
  await dialog.getByRole("button", { name: "Search", exact: true }).click();
  await expect(dialog).toContainText("Kochen mit Bibi Blocksberg");
  await expect(dialog).toContainText("Cookbook · Hardcover");
  await dialog.getByText("Genre, series and edition").click();

  await expect(dialog.getByLabel("Genre")).toHaveText("Cookbook");
  const hardcover = dialog
    .getByRole("group", { name: "Format" })
    .getByRole("button", { name: "Hardcover" });
  await expect(hardcover).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog).toBeHidden();
  await dismissToast(page);

  await page.getByRole("link", { name: /Kochen mit Bibi/ }).click();
  await expect(page.getByRole("region", { name: "Details" })).toContainText(
    "Cookbook",
  );
  await expect(
    page.getByRole("region", { name: "Copies and files" }),
  ).toContainText("Hardcover");

  // Looked up again, the book is known: no genre to choose, the copy's
  // format still comes prefilled.
  await page.goto("/library?add=true");
  await dialog
    .getByRole("searchbox", { name: "Title, author or ISBN" })
    .fill(cookbookIsbn);
  await dialog.getByRole("button", { name: "Search", exact: true }).click();
  await expect(dialog).toContainText("Kochen mit Bibi Blocksberg");
  await expect(dialog.getByLabel("Genre")).toHaveCount(0);
  await expect(dialog).toContainText("This book is already in your library");
  await expect(hardcover).toHaveAttribute("aria-pressed", "true");
});

test("filtering the library by genre and by no genre", async ({ page }) => {
  await setupAdmin(page);
  const crime = await genreId(page, "crime");
  for (const [title, id] of [
    ["Verblendung", crime],
    ["Dune", null],
    ["Sakrileg", crime],
  ] as const) {
    const book = await createBook(page, { title, copy: {} });
    if (id) {
      await page.request.patch(`/api/v1/books/${book.id}`, {
        data: { genreId: id },
      });
    }
  }
  await page.goto("/library");
  const books = page.getByRole("list", { name: "Books" }).getByRole("listitem");
  await expect(books).toHaveCount(3);

  const filterBy = (label: string) => filterByGenre(page, label);

  await filterBy("Crime");
  await expect(books).toHaveCount(2);
  await expect(books).toContainText(["Sakrileg", "Verblendung"]);
  await filterBy("No genre");
  await expect(books).toHaveCount(1);
  await expect(books).toContainText(["Dune"]);
  await filterBy("Any genre");
  await expect(books).toHaveCount(3);
});

test("the statistics break the year's books down by genre", async ({
  page,
}) => {
  const now = await stopClock(page, december);
  await setupAdmin(page);
  const year = now.getFullYear();
  const crime = await genreId(page, "crime");
  for (const [title, id] of [
    ["Verblendung", crime],
    ["Sakrileg", crime],
    ["Dune", null],
  ] as const) {
    const book = await createBook(page, { title, copy: {} });
    if (id) {
      await page.request.patch(`/api/v1/books/${book.id}`, {
        data: { genreId: id },
      });
    }
    await finishBook(page.request, book.id, `${year}-01-10`);
  }

  await page.goto("/statistics");
  const card = page.getByRole("region", { name: "By genre" });
  await expect(card.getByRole("term")).toHaveText(["Crime", "No genre"]);
  await expect(card.getByRole("definition")).toHaveText(["2", "1"]);
});

test("loading a book's details from the catalogue", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Kochen",
    isbns: [cookbookIsbn],
    copy: {},
  });
  const noIsbn = await createBook(page, { title: "Notes", copy: {} });

  await page.goto(`/books/${noIsbn.id}`);
  await expect(page.getByRole("heading", { name: "Notes" })).toBeVisible();
  const details = page.getByRole("dialog", { name: "Edit details" });
  const load = details.getByRole("button", {
    name: "Load details from the catalogue",
  });
  await editDetails(page);
  await expect(details).toBeVisible();
  await expect(load).toHaveCount(0);

  await page.goto(`/books/${book.id}`);
  await editDetails(page);
  await load.click();
  const dialog = page.getByRole("dialog", {
    name: "Load details from the catalogue?",
  });
  await expect(dialog).toContainText("will be replaced");
  await dialog.getByRole("button", { name: "Replace" }).click();
  await expect(dialog).toBeHidden();
  await expect(details).toBeHidden();

  await expect(
    page.getByRole("heading", { name: "Kochen mit Bibi Blocksberg" }),
  ).toBeVisible();
  await expect(page.getByRole("region", { name: "Details" })).toContainText(
    "Cookbook",
  );
  await expect(
    page.getByRole("region", { name: "Copies and files" }),
  ).toContainText("Hardcover");
});
