import type { Page } from "@playwright/test";
import { createBook } from "../catalogue.ts";
import {
  editDetails,
  expect,
  searchInAddress,
  setupAdmin,
  test,
} from "../fixtures.ts";
import { closeFilters, openFilters, pick } from "../pick.ts";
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

  await searchInAddress(page, "MIDDLE-EARTH");
  const books = page.getByRole("list", { name: "Books" }).getByRole("listitem");
  await expect(books).toHaveCount(2);
  await expect(books).toContainText([
    "The Fellowship of the Ring",
    "The Hobbit",
  ]);
});

test("the sort menu names the series order and Recently added can be chosen", async ({
  page,
}) => {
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

async function renameHeading(page: Page, from: string, to: string) {
  await page.getByRole("button", { name: `${from}, rename` }).click();
  const field = page.getByRole("textbox", { name: `Rename ${from}` });
  await field.fill(to);
  await field.press("Enter");
  return field;
}

test("a series is renamed from the library and the book page shows the new name", async ({
  page,
}) => {
  const id = await seedMiddleEarth(page);
  await page.goto(`/library?series=${id}`);

  await renameHeading(page, "Middle-earth", "Lord of the Rings");
  await expect(
    page.getByRole("heading", { name: "Lord of the Rings" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Lord of the Rings, rename" }),
  ).toBeFocused();

  await page.getByRole("link", { name: /The Hobbit/ }).click();
  await expect(page.getByText("Book 1 of Lord of the Rings")).toBeVisible();
});

test("renaming a series to another series's name shows the error and keeps the field", async ({
  page,
}) => {
  const id = await seedMiddleEarth(page);
  const other = await page.request.post("/api/v1/series", {
    data: { name: "Discworld" },
  });
  expect(other.status()).toBe(201);
  await page.goto(`/library?series=${id}`);

  const field = await renameHeading(page, "Middle-earth", "discworld");
  await expect(
    page.getByText("There is a series Discworld already."),
  ).toBeVisible();
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("discworld");
});

test("the heading says what one has, with gaps only while the whole series is listed", async ({
  page,
}) => {
  await setupAdmin(page);
  for (const [title, seriesPosition] of [
    ["The Colour of Magic", 1],
    ["Equal Rites", 3],
  ] as const) {
    const book = await createBook(page, {
      title,
      seriesName: "Discworld",
      seriesPosition,
      copy: {},
    });
    if (seriesPosition === 3) {
      const res = await page.request.post(
        `/api/v1/reading/books/${book.id}/finish`,
        {
          data: { date: "2026-01-05" },
        },
      );
      expect(res.ok()).toBe(true);
    }
  }

  const { items } = await (await page.request.get("/api/v1/series")).json();
  await page.goto(`/library?series=${items[0].id}`);
  await expect(page.getByText("2 of 3, 1 read")).toBeVisible();
  await searchInAddress(page, "Equal");
  await expect(page.getByText("2 books, 1 read")).toBeVisible();
});

test("a series without books is gone from the filter and from the Series field", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Emma",
    seriesName: "Hobbits",
    copy: {},
  });
  await createBook(page, { title: "Dune", seriesName: "Dune", copy: {} });
  await page.goto("/library");
  await openSeriesFilter(page);
  await pick(page, "Hobbits");
  await closeFilters(page);
  await expect(page.getByRole("heading", { name: "Hobbits" })).toBeVisible();

  await page.getByRole("link", { name: /Emma/ }).click();
  await editDetails(page);
  const dialog = page.getByRole("dialog", { name: "Edit details" });
  await dialog.getByRole("button", { name: "Clear series" }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(new RegExp(book.id));

  await page.goBack();
  await expect(toasts(page)).toContainText("Hobbits had no books left.");
  await expect(page).not.toHaveURL(/series=/);
  await expect(page.getByRole("link", { name: /Emma/ })).toBeVisible();

  await openSeriesFilter(page);
  await expect(page.getByText("Dune", { exact: true }).last()).toBeVisible();
  await expect(page.getByText("Hobbits", { exact: true })).toHaveCount(0);
});

async function openSeriesFilter(page: Page) {
  const panel = await openFilters(page);
  await panel.getByRole("button", { name: /^Series/ }).click();
}
