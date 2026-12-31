import type { Page } from "@playwright/test";
import { createBook } from "../catalogue.ts";
import { editDetails, expect, setupAdmin, test } from "../fixtures.ts";
import { pick } from "../pick.ts";
import { toasts } from "../toast.ts";

test("creating a series from Edit details and viewing it in order with gaps", async ({
  page,
}) => {
  await setupAdmin(page);
  const first = await createBook(page, {
    title: "Philosopher's Stone",
    authors: ["J. K. Rowling"],
    copy: {},
  });
  const third = await createBook(page, {
    title: "Prisoner of Azkaban",
    authors: ["J. K. Rowling"],
    copy: {},
  });

  // Assign the first book to a new series from Edit details.
  await page.goto(`/books/${first.id}`);
  await editDetails(page);
  let dialog = page.getByRole("dialog", { name: "Edit details" });
  await dialog.getByRole("combobox", { name: "Series" }).fill("Harry Potter");
  await dialog.getByRole("option", { name: 'Create "Harry Potter"' }).click();
  await dialog.getByLabel("Number").fill("1");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Book 1 of Harry Potter")).toBeVisible();

  // Assign the third book to the existing series with Number 3 (leaving Book 2 as a gap).
  await page.goto(`/books/${third.id}`);
  await editDetails(page);
  dialog = page.getByRole("dialog", { name: "Edit details" });
  await dialog.getByRole("combobox", { name: "Series" }).fill("Harry");
  await dialog.getByRole("option", { name: "Harry Potter" }).click();
  await dialog.getByLabel("Number").fill("3");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Book 3 of Harry Potter")).toBeVisible();

  // Follow the series link to the library filtered by that series.
  await page.getByRole("link", { name: "Harry Potter" }).click();
  await expect(page).toHaveURL(/\/library\?.*series=/);

  const list = page.getByRole("list", { name: "Books" });
  const items = list.getByRole("listitem");
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).toContainText("Book 1");
  await expect(items.nth(0)).toContainText("Philosopher's Stone");
  await expect(items.nth(1)).toContainText("Book 2 · not in the library");
  await expect(items.nth(2)).toContainText("Book 3");
  await expect(items.nth(2)).toContainText("Prisoner of Azkaban");
});

test("the Series field keeps what is typed when it starts with an existing series", async ({
  page,
}) => {
  await setupAdmin(page);
  const res = await page.request.post("/api/v1/series", {
    data: { name: "Dune" },
  });
  expect(res.status()).toBe(201);
  const book = await createBook(page, { title: "Heretics", copy: {} });

  await page.goto(`/books/${book.id}`);
  await editDetails(page);
  const dialog = page.getByRole("dialog", { name: "Edit details" });
  const series = dialog.getByRole("combobox", { name: "Series" });
  await series.pressSequentially("Dune Chronicles");

  await expect(series).toHaveValue("Dune Chronicles");
  await expect(
    dialog.getByRole("option", { name: 'Create "Dune Chronicles"' }),
  ).toBeVisible();
});

test("the Series field works from the keyboard and Escape closes its list first", async ({
  page,
}) => {
  await setupAdmin(page);
  const res = await page.request.post("/api/v1/series", {
    data: { name: "Dune" },
  });
  expect(res.status()).toBe(201);
  const book = await createBook(page, { title: "Heretics", copy: {} });

  await page.goto(`/books/${book.id}`);
  await editDetails(page);
  const dialog = page.getByRole("dialog", { name: "Edit details" });
  const series = dialog.getByRole("combobox", { name: "Series" });

  // Arrow Down moves to the first option and Enter chooses it without
  // submitting the form.
  await series.fill("Du");
  await series.press("ArrowDown");
  await expect(dialog.getByRole("option", { name: "Dune" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await series.press("Enter");
  await expect(series).toHaveValue("Dune");
  await expect(dialog.getByRole("listbox")).toBeHidden();
  await expect(dialog).toBeVisible();

  // The first Escape closes the open list, the second the dialog.
  await series.fill("Du");
  await expect(dialog.getByRole("option", { name: "Dune" })).toBeVisible();
  await series.press("Escape");
  await expect(dialog.getByRole("listbox")).toBeHidden();
  await expect(dialog).toBeVisible();
  await series.press("Escape");
  await expect(dialog).toBeHidden();
});

async function seedMiddleEarth(page: Page) {
  await setupAdmin(page);
  const created = await page.request.post("/api/v1/series", {
    data: { name: "Middle-earth" },
  });
  expect(created.status()).toBe(201);
  const { id } = (await created.json()) as { id: string };
  for (const [title, seriesPosition] of [
    ["The Hobbit", 1],
    ["The Fellowship of the Ring", 2],
  ] as const) {
    const res = await page.request.post("/api/v1/books", {
      data: { title, seriesId: id, seriesPosition, copy: {} },
    });
    expect(res.status()).toBe(201);
  }
  await createBook(page, { title: "Dune", copy: {} });
  return id;
}

test("searching for a series's name finds its books", async ({ page }) => {
  await seedMiddleEarth(page);
  await page.goto("/library");

  await page.getByRole("searchbox").fill("MIDDLE-EARTH");
  const books = page.getByRole("list", { name: "Books" }).getByRole("listitem");
  await expect(books).toHaveCount(2);
  await expect(books).toContainText([
    "The Fellowship of the Ring",
    "The Hobbit",
  ]);
});

test("the sort menu names the series order and Recently added can be chosen", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "the menu is the desktop's, the phone has the sheet");
  const id = await seedMiddleEarth(page);
  await page.goto(`/library?series=${id}`);
  const books = page.getByRole("list", { name: "Books" }).getByRole("listitem");
  await expect(books).toContainText(["The Hobbit", "The Fellowship"]);

  await page
    .getByRole("button", { name: "Sort: Number in the series" })
    .click();
  await expect(
    page.getByRole("menuitemradio", { name: "Number in the series" }),
  ).toBeChecked();
  await page.getByRole("menuitemradio", { name: "Recently added" }).click();
  await expect(page).toHaveURL(/sort=added/);
  await expect(books).toContainText(["The Fellowship", "The Hobbit"]);

  await page.getByRole("button", { name: "Sort: Recently added" }).click();
  await page
    .getByRole("menuitemradio", { name: "Number in the series" })
    .click();
  await expect(page).not.toHaveURL(/sort=/);
  await expect(books).toContainText(["The Hobbit", "The Fellowship"]);
});

test("the sheet names the series order and Recently added can be chosen", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "the sheet is the phone's");
  const id = await seedMiddleEarth(page);
  await page.goto(`/library?series=${id}`);
  const books = page.getByRole("list", { name: "Books" }).getByRole("listitem");
  await expect(books).toContainText(["The Hobbit", "The Fellowship"]);

  await page.getByRole("button", { name: "Sort and filter" }).click();
  const sortRow = page.getByRole("button", { name: /^Sort by/ });
  await expect(sortRow).toContainText("Number in the series");
  await sortRow.click();
  await page.getByRole("radio", { name: "Recently added" }).click();
  await expect(page).toHaveURL(/sort=added/);
  await page
    .getByRole("dialog", { name: "Sort and filter" })
    .getByRole("button", { name: "Done" })
    .click();
  await expect(books).toContainText(["The Fellowship", "The Hobbit"]);
});

test("a series is renamed from the library and the book page shows the new name", async ({
  page,
}) => {
  const id = await seedMiddleEarth(page);
  await page.goto(`/library?series=${id}`);

  await page.getByRole("button", { name: "More for Middle-earth" }).click();
  await page.getByRole("menuitem", { name: "Rename…" }).click();
  const dialog = page.getByRole("dialog", { name: "Rename Middle-earth" });
  await dialog.getByLabel("Name").fill("Lord of the Rings");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("heading", { name: "Lord of the Rings" }),
  ).toBeVisible();

  await page.getByRole("link", { name: /The Hobbit/ }).click();
  await expect(page.getByText("Book 1 of Lord of the Rings")).toBeVisible();
});

test("renaming a series to another series's name shows the error and keeps the dialog", async ({
  page,
}) => {
  const id = await seedMiddleEarth(page);
  const other = await page.request.post("/api/v1/series", {
    data: { name: "Discworld" },
  });
  expect(other.status()).toBe(201);
  await page.goto(`/library?series=${id}`);

  await page.getByRole("button", { name: "More for Middle-earth" }).click();
  await page.getByRole("menuitem", { name: "Rename…" }).click();
  const dialog = page.getByRole("dialog", { name: "Rename Middle-earth" });
  await dialog.getByLabel("Name").fill("discworld");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(
    dialog.getByText("There is already a series with this name."),
  ).toBeVisible();
  await expect(dialog).toBeVisible();
});

test("a series with books cannot be deleted from the menu", async ({
  page,
}) => {
  const id = await seedMiddleEarth(page);
  await page.goto(`/library?series=${id}`);

  await page.getByRole("button", { name: "More for Middle-earth" }).click();
  await expect(page.getByRole("menuitem", { name: "Rename…" })).toBeVisible();
  await expect(
    page.getByRole("menuitem", { name: "Delete series" }),
  ).toHaveCount(0);
});

/** Opens the Library with the empty series "Hobbits" chosen in its filter. */
async function openEmptySeries(page: Page, isMobile: boolean) {
  await seedMiddleEarth(page);
  const created = await page.request.post("/api/v1/series", {
    data: { name: "Hobbits" },
  });
  expect(created.status()).toBe(201);
  const { id } = (await created.json()) as { id: string };
  await page.goto("/library");
  await openSeriesFilter(page, isMobile);
  await pick(page, "Hobbits (no books)");
  if (isMobile) await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("heading", { name: "Hobbits" })).toBeVisible();
  await expect(page.getByText("No books match your search")).toBeVisible();
  return id;
}

async function openSeriesFilter(page: Page, isMobile: boolean) {
  if (isMobile) {
    await page.getByRole("button", { name: "Sort and filter" }).click();
    await page.getByRole("button", { name: /^Series/ }).click();
  } else {
    await page.getByRole("button", { name: "Series" }).click();
  }
}

async function deleteHobbits(page: Page) {
  await page.getByRole("button", { name: "More for Hobbits" }).click();
  await page.getByRole("menuitem", { name: "Delete series" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).not.toHaveURL(/series=/);
  await expect(page.getByRole("heading", { name: "Hobbits" })).toBeHidden();
  await expect(toasts(page)).toContainText("Hobbits deleted");
}

const seriesNames = async (page: Page) => {
  const res = await page.request.get("/api/v1/series");
  expect(res.status()).toBe(200);
  const { items } = await res.json();
  return items.map((series: { name: string }) => series.name);
};

test("an empty series is deleted without a question and leaves every list", async ({
  page,
  isMobile,
}) => {
  await openEmptySeries(page, isMobile);
  await deleteHobbits(page);

  await openSeriesFilter(page, isMobile);
  await expect(page.getByText("Middle-earth", { exact: true })).toBeVisible();
  await expect(page.getByText("Hobbits (no books)")).toHaveCount(0);
  await page.keyboard.press("Escape");

  await page.getByRole("link", { name: /Dune/ }).click();
  await editDetails(page);
  const field = page
    .getByRole("dialog", { name: "Edit details" })
    .getByRole("combobox", { name: "Series" });
  await field.fill("Hobbits");
  await expect(
    page.getByRole("option", { name: 'Create "Hobbits"' }),
  ).toBeVisible();
  await expect(
    page.getByRole("option", { name: "Hobbits", exact: true }),
  ).toHaveCount(0);
  expect(await seriesNames(page)).toContain("Hobbits");
});

test("an empty series comes back with Undo, and goes once its time is up", async ({
  page,
  isMobile,
}) => {
  await page.clock.install();
  await openEmptySeries(page, isMobile);
  await deleteHobbits(page);
  await toasts(page).getByRole("button", { name: "Undo" }).click();
  await openSeriesFilter(page, isMobile);
  await pick(page, "Hobbits (no books)");
  if (isMobile) await page.getByRole("button", { name: "Done" }).click();

  await deleteHobbits(page);
  await page.clock.fastForward(9_000);
  expect(await seriesNames(page)).toContain("Hobbits");
  await page.clock.fastForward(1_000);
  await expect.poll(() => seriesNames(page)).not.toContain("Hobbits");
  await expect(toasts(page).getByRole("button", { name: "Undo" })).toHaveCount(
    0,
  );
});

test("a series that got a book meanwhile comes back and says why", async ({
  page,
  isMobile,
}) => {
  await page.clock.install();
  const seriesId = await openEmptySeries(page, isMobile);
  await deleteHobbits(page);
  const res = await page.request.post("/api/v1/books", {
    data: { title: "There and Back Again", seriesId, copy: {} },
  });
  expect(res.status()).toBe(201);
  await page.clock.fastForward(10_000);
  await expect(toasts(page)).toContainText(
    "Hobbits could not be deleted. Remove all books from this series first.",
  );
  await openSeriesFilter(page, isMobile);
  await pick(page, "Hobbits");
  await expect(page.getByRole("heading", { name: "Hobbits" })).toBeVisible();
});
