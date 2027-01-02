import type { Page } from "@playwright/test";
import { createBook } from "../catalogue.ts";
import { expect, find, setupAdmin, test } from "../fixtures.ts";

const isbn = "9780140328721";
const title = "Fantastic Mr. Fox";
const dialog = (page: Page) =>
  page.getByRole("dialog", { name: "Find or add" });
const choices = (page: Page) =>
  dialog(page).getByRole("radiogroup", { name: "Which one is in your hand?" });
const choice = (page: Page, name: string | RegExp) =>
  choices(page).getByRole("radio", { name });
const press = (page: Page, name: string | RegExp) =>
  dialog(page).getByRole("button", { name }).click();
const added = (page: Page, message: string) =>
  expect(dialog(page).getByRole("heading", { name: message })).toBeVisible();
const undone = async (page: Page) => {
  await press(page, "Undo");
  await expect(
    dialog(page).getByRole("button", { name: "Undone" }),
  ).toBeVisible();
};

const books = async (page: Page) =>
  (await (await page.request.get("/api/v1/books")).json()).items as {
    id: string;
    title: string;
  }[];
const book = async (page: Page, id: string) =>
  (await page.request.get(`/api/v1/books/${id}`)).json();

async function openCard(page: Page) {
  await page.goto("/library");
  await find(page, isbn);
  await dialog(page)
    .getByRole("option", { name: /Fantastic Mr. Fox/ })
    .first()
    .click();
  await expect(
    dialog(page).getByRole("heading", { name: title }),
  ).toBeVisible();
}

/** Two volumes of one's own, either of which the found book may be. */
async function twoVolumes(page: Page) {
  await setupAdmin(page);
  const volume = (number: number) =>
    createBook(page, {
      title: `${title} (Band ${number})`,
      authors: ["Roald Dahl"],
      publishedYear: 1970 + number,
      pageCount: 90 + number,
      copy: {},
    });
  const [two, three] = [await volume(2), await volume(3)];
  await openCard(page);
  return { two, three };
}

test("several likely books: nothing is chosen, and adding asks first", async ({
  page,
}) => {
  await twoVolumes(page);
  await expect(choices(page).getByRole("radio")).toHaveCount(3);
  await expect(choice(page, /Band 2.*1972.*92 pages/)).not.toBeChecked();
  await expect(choice(page, /It is another book/)).not.toBeChecked();
  const cover = choices(page).locator("label > :not(input)").first();
  const { width = 0, height = 0 } = (await cover.boundingBox()) ?? {};
  expect(height / width).toBeCloseTo(1.5, 1);

  await press(page, "Add to your library");
  await expect(
    dialog(page).getByText("First choose the one you have."),
  ).toBeVisible();
  await expect(choice(page, /Band 2/)).toBeFocused();
  expect(await books(page)).toHaveLength(2);

  await page.keyboard.press("Space");
  await expect(choice(page, /Band 2/)).toBeChecked();
  await expect(
    dialog(page).getByText("First choose the one you have."),
  ).toBeHidden();
  await page.keyboard.press("ArrowRight");
  await expect(choice(page, /Band 3/)).toBeChecked();
});

test("choosing one's own book adds a copy of it", async ({ page }) => {
  const { three } = await twoVolumes(page);
  await dialog(page).getByText("More", { exact: true }).click();
  await choice(page, /Band 3/).check();

  await expect(
    dialog(page).getByRole("radio", { name: "One more copy" }),
  ).toBeChecked();
  await expect(dialog(page).getByText("Yours, without a place")).toBeVisible();
  await expect(
    dialog(page).getByRole("combobox", { name: "Series" }),
  ).toBeHidden();
  await press(page, "Add to your library");
  await added(page, `${title} (Band 3) is in your library`);
  expect(await books(page)).toHaveLength(2);
  expect((await book(page, three.id)).copies).toHaveLength(2);
});

test("another book is added as a new one", async ({ page }) => {
  await twoVolumes(page);
  await choice(page, /It is another book/).check();
  await expect(
    dialog(page).getByRole("radio", { name: "It is ours" }),
  ).toBeChecked();
  await press(page, "Add to your library");
  await added(page, `${title} is in your library`);
  expect(await books(page)).toHaveLength(3);
});

test("a second try with another choice makes its own copy", async ({
  page,
}) => {
  const { three } = await twoVolumes(page);
  await page.route(`**/api/v1/reading/books/${three.id}`, (route) =>
    route.request().method() === "PUT"
      ? route.fulfill({ status: 500 })
      : route.continue(),
  );
  await choice(page, /Band 3/).check();
  await dialog(page).getByText("More", { exact: true }).click();
  await dialog(page).getByRole("switch", { name: "I am reading it" }).click();
  await press(page, "Add to your library");
  await expect(dialog(page).getByRole("alert")).toBeVisible();

  await page.unroute(`**/api/v1/reading/books/${three.id}`);
  await press(page, "Hardcover");
  await press(page, "Try again");
  await added(page, `${title} (Band 3) is in your library`);
  expect((await book(page, three.id)).copies).toHaveLength(3);
});

test("a taken ISBN leads to the book that has it", async ({ page }) => {
  await setupAdmin(page);
  await openCard(page);
  await createBook(page, { title: "Other Fox", isbns: [isbn], copy: {} });
  await press(page, "Add to your library");
  await expect(
    dialog(page).getByText("Another book already has this ISBN."),
  ).toBeVisible();
  await press(page, "Open that book");
  await expect(page.getByRole("heading", { name: "Other Fox" })).toBeVisible();
  await expect(dialog(page)).toBeHidden();
});

test("Undo takes a borrowed book back", async ({ page }) => {
  await setupAdmin(page);
  await openCard(page);
  await dialog(page).getByRole("radio", { name: "Borrowed" }).check();
  await dialog(page).getByLabel("Find or add a person").fill("Lena");
  await press(page, "Add as borrowed from Lena");
  await added(page, `${title} is borrowed from Lena`);
  await undone(page);
  expect(await books(page)).toHaveLength(0);
});

test("Undo takes a wish back", async ({ page }) => {
  await setupAdmin(page);
  await openCard(page);
  await dialog(page).getByRole("radio", { name: "Wishlist" }).check();
  await press(page, "Put on my wishlist");
  await added(page, `${title} is on your wishlist`);
  await undone(page);
  expect(await books(page)).toHaveLength(0);
  const wishes = await page.request.get("/api/v1/reading/want?reach=wishlist");
  expect((await wishes.json()).items).toHaveLength(0);
});

test("a series set on the card reaches the server", async ({ page }) => {
  await setupAdmin(page);
  await openCard(page);
  await dialog(page).getByText("More", { exact: true }).click();
  await dialog(page).getByRole("combobox", { name: "Series" }).fill("Foxes");
  await dialog(page).getByRole("option", { name: 'Create "Foxes"' }).click();
  await press(page, "Add to your library");
  await added(page, `${title} is in your library`);
  const [fox] = await books(page);
  expect((await book(page, fox?.id ?? "")).series.name).toBe("Foxes");
});

test("borrowing again after a lost answer makes one loan", async ({ page }) => {
  await setupAdmin(page);
  await createBook(page, {
    title: `${title} (Band 2)`,
    authors: ["Roald Dahl"],
    wantToRead: true,
  });
  let lost = false;
  await page.route("**/api/v1/loans/borrowed", async (route) => {
    if (lost) return route.continue();
    lost = true;
    await route.fetch();
    await route.abort();
  });
  await openCard(page);
  await choice(page, /Band 2/).check();
  await dialog(page).getByRole("radio", { name: "Borrowed" }).check();
  await dialog(page).getByLabel("Find or add a person").fill("Lena");
  await press(page, "Add as borrowed from Lena");
  await press(page, "Try again");
  await added(page, `${title} (Band 2) is borrowed from Lena`);
  const loans = await page.request.get("/api/v1/loans/borrowed");
  expect((await loans.json()).items).toHaveLength(1);
});

test("an Undo whose answer was lost can be pressed again", async ({ page }) => {
  await setupAdmin(page);
  let lost = false;
  await page.route("**/api/v1/loans/*", async (route) => {
    if (lost || route.request().method() !== "DELETE") return route.fallback();
    lost = true;
    await route.fetch();
    await route.abort();
  });
  await createBook(page, {
    title: `${title} (Band 2)`,
    authors: ["Roald Dahl"],
    wantToRead: true,
  });
  await openCard(page);
  await choice(page, /Band 2/).check();
  await dialog(page).getByRole("radio", { name: "Borrowed" }).check();
  await dialog(page).getByLabel("Find or add a person").fill("Lena");
  await press(page, "Add as borrowed from Lena");
  await added(page, `${title} (Band 2) is borrowed from Lena`);
  await press(page, "Undo");
  await press(page, "Try again");
  await expect(
    dialog(page).getByRole("button", { name: "Undone" }),
  ).toBeVisible();
});

/** The server gets the first request, and its answer never arrives. */
async function loseAnswer(page: Page, url: string) {
  let lost = false;
  await page.route(url, async (route) => {
    if (lost || route.request().method() !== "POST") return route.fallback();
    lost = true;
    await route.fetch();
    await route.abort();
  });
}

test("adding a copy again after a lost answer makes one", async ({ page }) => {
  const { three } = await twoVolumes(page);
  await loseAnswer(page, `**/api/v1/books/${three.id}/copies`);
  await dialog(page).getByText("More", { exact: true }).click();
  await choice(page, /Band 3/).check();
  await press(page, "Add to your library");
  await press(page, "Try again");
  await added(page, `${title} (Band 3) is in your library`);
  expect((await book(page, three.id)).copies).toHaveLength(2);
});

test("adding a book again after a lost answer makes one", async ({ page }) => {
  await setupAdmin(page);
  await loseAnswer(page, "**/api/v1/books");
  await page.route("**/api/v1/metadata/**", (route) => route.abort());
  await page.goto("/library");
  await find(page, "Momo");
  await dialog(page)
    .getByRole("option", { name: /by hand/ })
    .click();
  await press(page, "Add to your library");
  await press(page, "Try again");
  await added(page, "In your library");
  const [only, ...more] = await books(page);
  expect(more).toHaveLength(0);
  expect((await book(page, only?.id ?? "")).copies).toHaveLength(1);
});
