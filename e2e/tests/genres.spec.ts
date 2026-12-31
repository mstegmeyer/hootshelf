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
import { choose, pick } from "../pick.ts";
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
  await expect(page).toHaveURL(/\/genres$/);
  const list = page.getByRole("list", { name: "Genres" });
  // Built-in genres in the interface language, alphabetically.
  await expect(list.getByRole("button").first()).toHaveText(
    /^Art & photography/,
  );
  await expect(list.getByRole("button", { name: /^Crime/ })).toHaveText(
    "Crime1",
  );

  await page.getByRole("button", { name: "Add genre" }).click();
  const dialog = page.getByRole("dialog", { name: "Add a genre" });
  await expect(dialog.getByLabel("Name")).toBeFocused();
  await dialog.getByLabel("Name").fill("Cozy mystery");
  await dialog.getByRole("button", { name: "Add" }).click();
  await expect(dialog).toBeHidden();
  const cozy = page.getByRole("region", { name: "Cozy mystery" });
  await expect(cozy).toContainText("0 books");

  await page.getByRole("button", { name: "Add genre" }).click();
  await dialog.getByLabel("Name").fill("cozy MYSTERY");
  await dialog.getByRole("button", { name: "Add" }).click();
  await expect(dialog).toContainText(
    "There is already a genre with this name.",
  );
  await dialog.getByRole("button", { name: "Close" }).click();

  await list.getByRole("button", { name: /^Crime/ }).click();
  const panel = page.getByRole("region", { name: "Crime" });
  await panel.getByLabel("Name").fill("Krimi");
  await panel.getByRole("button", { name: "Save" }).click();
  await expect(list.getByRole("button", { name: /^Krimi/ })).toBeVisible();

  await page
    .getByRole("region", { name: "Krimi" })
    .getByRole("button", { name: "Delete genre" })
    .click();
  await expect(list.getByRole("button", { name: /^Krimi/ })).toHaveCount(0);
  await expect(list.getByRole("status")).toHaveText("Krimi deleted");
  // The book keeps the genre until the deletion is sent, here by leaving.
  const bookGenre = async () => {
    const res = await page.request.get(`/api/v1/books/${book.id}`);
    return (await res.json()).genre;
  };
  expect(await bookGenre()).toMatchObject({ name: "Krimi" });
  await page.goto("about:blank");
  await expect.poll(bookGenre).toBeNull();

  await page.goto(`/books/${book.id}`);
  await expect(
    page.getByRole("region", { name: "Details" }).getByText("No genre"),
  ).toBeVisible();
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

test("filtering the library by genre and by no genre", async ({
  page,
  isMobile,
}) => {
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

  const filterBy = async (label: string) => {
    if (isMobile) {
      await page.getByRole("button", { name: "Sort and filter" }).click();
      const sheet = page.getByRole("dialog", { name: "Sort and filter" });
      await sheet.getByRole("button", { name: /^Genre/ }).click();
      await pick(page, label);
      await page.getByRole("button", { name: "Done" }).click();
    } else {
      await choose(page.getByRole("button", { name: /^Genre/ }), label);
    }
  };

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
