import type { Page } from "@playwright/test";
import { createBook } from "../catalogue.ts";
import { expect, find, setupAdmin, test } from "../fixtures.ts";

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

const dialog = (page: Page) =>
  page.getByRole("dialog", { name: "Find or add" });
const title = (page: Page) => dialog(page).getByLabel("Title", { exact: true });
const isbn = (page: Page) =>
  dialog(page).getByRole("textbox", { name: "ISBN" });
const add = (page: Page) =>
  dialog(page).getByRole("button", { name: "Add to your library" });
const more = (page: Page) => dialog(page).getByText("More", { exact: true });
const discard = (page: Page) => page.getByRole("dialog", { name: /Discard/ });

async function byHand(page: Page, words: string) {
  await page.route("**/api/v1/metadata/**", (route) => route.abort());
  await page.goto("/library");
  await find(page, words);
  await dialog(page)
    .getByRole("option", { name: /by hand/ })
    .click();
  await expect(title(page)).toBeFocused();
}

const books = async (page: Page) =>
  (await (await page.request.get("/api/v1/books")).json()).items;

test("the words in the field are the title", async ({ page }) => {
  await setupAdmin(page);
  await byHand(page, "Momo");
  await expect(title(page)).toHaveValue("Momo");
  await dialog(page).getByLabel("Authors").fill("Michael Ende");
  await add(page).click();

  await expect(
    dialog(page).getByRole("heading", { name: "In your library" }),
  ).toBeFocused();
  expect(await books(page)).toMatchObject([
    { title: "Momo", authors: ["Michael Ende"] },
  ]);
});

test("an ISBN in the field is the ISBN", async ({ page }) => {
  await setupAdmin(page);
  await byHand(page, "978-0-00-000000-2");
  await expect(title(page)).toHaveValue("");
  await more(page).click();
  await expect(isbn(page)).toHaveValue("9780000000002");
});

test("nothing is sent without a title or with a wrong number", async ({
  page,
}) => {
  await setupAdmin(page);
  await byHand(page, "Momo");
  await title(page).fill("");
  await add(page).click();
  await expect(title(page)).toBeFocused();
  await expect(title(page)).toHaveAccessibleDescription(
    "Give the book a title first.",
  );

  await title(page).fill("Momo");
  await more(page).click();
  const year = dialog(page).getByLabel("Year");
  await year.fill("9999");
  await more(page).click();
  await add(page).click();
  await expect(year).toBeFocused();
  await expect(year).toHaveAccessibleDescription(
    "The year can be at most next year",
  );

  await year.fill("1973");
  const pages = dialog(page).getByLabel("Pages");
  await pages.fill("0");
  await title(page).press("Enter");
  await expect(pages).toBeFocused();
  await expect(pages).toHaveAccessibleDescription(
    "Enter between 1 and 100,000 pages",
  );
  expect(await books(page)).toEqual([]);

  await pages.fill("227");
  await title(page).press("Enter");
  await expect(
    dialog(page).getByRole("heading", { name: "In your library" }),
  ).toBeVisible();
});

test("an ISBN that is none is refused at its field", async ({ page }) => {
  await setupAdmin(page);
  await byHand(page, "Momo");
  await more(page).click();
  await isbn(page).fill("123");
  await more(page).click();
  await add(page).click();

  await expect(isbn(page)).toBeFocused();
  await expect(
    dialog(page).getByText(/One of the ISBNs is not valid/),
  ).toBeVisible();
  expect(await books(page)).toEqual([]);
});

test("a taken ISBN leads to the book that has it", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "The Name of the Rose",
    isbns: ["9780156001311"],
    copy: {},
  });
  await byHand(page, "Rose");
  await more(page).click();
  await isbn(page).fill("0-15-600131-4");
  await add(page).click();

  await expect(isbn(page)).toBeFocused();
  await expect(
    dialog(page).getByText("Another book already has this ISBN."),
  ).toBeVisible();
  await dialog(page).getByRole("button", { name: "Open that book" }).click();
  await expect(page).toHaveURL(new RegExp(`/books/${book.id}$`));
  await expect(dialog(page)).toBeHidden();
});

async function chooseCover(page: Page) {
  await more(page).click();
  await dialog(page).getByRole("button", { name: "Choose cover" }).click();
  const picker = page.getByRole("dialog", { name: "Choose cover" });
  await picker.getByLabel("Upload image").setInputFiles({
    name: "cover.png",
    mimeType: "image/png",
    buffer: png,
  });
  await picker.getByRole("button", { name: "Use this cover" }).click();
  await expect(picker).toBeHidden();
}

test("a cover of one's own is stored with the book", async ({ page }) => {
  await setupAdmin(page);
  await byHand(page, "Momo");
  await chooseCover(page);
  await add(page).click();

  await expect(
    dialog(page).getByRole("heading", { name: "In your library" }),
  ).toBeVisible();
  const [book] = await books(page);
  expect(book.thumbnailUrl).toBeTruthy();
});

test("a refused cover leaves the book and says so", async ({ page }) => {
  await setupAdmin(page);
  await page.route("**/api/v1/books/*/cover", (route) =>
    route.fulfill({
      status: 413,
      json: { error: { code: "file_too_large", message: "too large" } },
    }),
  );
  await byHand(page, "Momo");
  await chooseCover(page);
  await add(page).click();

  await expect(
    dialog(page).getByRole("heading", {
      name: /its cover could not be saved/,
    }),
  ).toBeFocused();
  expect(await books(page)).toHaveLength(1);
});

test("borrowed from a new person", async ({ page }) => {
  await setupAdmin(page);
  await byHand(page, "Momo");
  await dialog(page).getByText("Borrowed", { exact: true }).click();
  await dialog(page).getByLabel("Find or add a person").fill("Lena");
  await dialog(page)
    .getByRole("button", { name: "Add as borrowed from Lena" })
    .click();

  await expect(
    dialog(page).getByRole("heading", { name: "Borrowed" }),
  ).toBeVisible();
});

test("a wish, and Undo takes it back", async ({ page }) => {
  await setupAdmin(page);
  await byHand(page, "Momo");
  await dialog(page).getByText("Wishlist", { exact: true }).click();
  await dialog(page)
    .getByRole("button", { name: "Put on my wishlist" })
    .click();
  await dialog(page).getByRole("button", { name: "Undo" }).click();
  await expect(
    dialog(page).getByRole("button", { name: "Undone" }),
  ).toBeVisible();
  await expect.poll(() => books(page)).toEqual([]);
});

test("closing or going back with something typed asks first", async ({
  page,
}) => {
  await setupAdmin(page);
  await byHand(page, "Momo");
  await dialog(page)
    .getByRole("button", { name: "Back to the results" })
    .click();
  await expect(title(page)).toBeHidden();
  await expect(discard(page)).toBeHidden();

  await dialog(page)
    .getByRole("option", { name: /by hand/ })
    .click();
  await dialog(page).getByLabel("Authors").fill("Ende");
  await page.goBack();
  await expect(discard(page)).toBeVisible();
  await discard(page).getByRole("button", { name: /Keep/ }).click();
  await page.keyboard.press("Escape");
  await expect(discard(page)).toBeVisible();
});

test("with Keep adding, what was typed stays until the server has taken it", async ({
  page,
}) => {
  await setupAdmin(page);
  await createBook(page, {
    title: "The Name of the Rose",
    isbns: ["9780156001311"],
    copy: {},
  });
  await byHand(page, "Rose");
  await dialog(page).getByRole("switch", { name: "Keep adding" }).click();
  await more(page).click();
  await isbn(page).fill("9780156001311");
  await add(page).click();
  await expect(
    dialog(page).getByText("Another book already has this ISBN."),
  ).toBeVisible();
  await expect(title(page)).toHaveValue("Rose");

  await isbn(page).fill("");
  await dialog(page).getByRole("button", { name: "Try again" }).click();
  const field = dialog(page).getByRole("combobox", { name: "Find or add" });
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("");
  await expect(discard(page)).toBeHidden();
  await expect(
    dialog(page).getByRole("region", { name: "Added just now" }),
  ).toContainText("Rose");
  expect(await books(page)).toHaveLength(2);
});

test("the scrolled card stays below the close button", async ({ page }) => {
  await setupAdmin(page);
  await byHand(page, "Momo");
  await more(page).click();
  const close = await dialog(page)
    .getByRole("button", { name: "Close" })
    .boundingBox();
  const top = await title(page).evaluate(
    (field) =>
      field.closest(".overflow-y-auto")?.getBoundingClientRect().top ?? 0,
  );
  expect(top).toBeGreaterThanOrEqual((close?.y ?? 0) + (close?.height ?? 0));
});

test("a picked cover can be taken away again", async ({ page }) => {
  await setupAdmin(page);
  await byHand(page, "Momo");
  await chooseCover(page);
  await dialog(page).getByRole("button", { name: "Remove cover" }).click();
  await expect(
    dialog(page).getByRole("button", { name: "Remove cover" }),
  ).toBeHidden();
  await add(page).click();

  await expect(
    dialog(page).getByRole("heading", { name: "In your library" }),
  ).toBeVisible();
  const [book] = await books(page);
  expect(book.thumbnailUrl).toBeNull();
});

test("on touch the card's controls are large enough", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "the touch screen");
  await setupAdmin(page);
  await byHand(page, "Momo");
  await more(page).click();
  for (const name of ["Close", "Add listening length"]) {
    const box = await dialog(page).getByRole("button", { name }).boundingBox();
    expect(box?.height, name).toBeGreaterThanOrEqual(44);
  }
  // The words switch it too, as those of Keep adding do.
  await dialog(page).getByText("I am reading it").click();
  await expect(
    dialog(page).getByRole("switch", { name: "I am reading it" }),
  ).toBeChecked();
});
