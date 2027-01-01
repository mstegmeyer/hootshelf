import type { Page } from "@playwright/test";
import { createBook } from "../catalogue.ts";
import { expect, find, setupAdmin, test } from "../fixtures.ts";
import { createContact, lendCopy } from "../loans.ts";
import { toasts } from "../toast.ts";

const dialog = (page: Page) =>
  page.getByRole("dialog", { name: "Find or add" });
const field = (page: Page) =>
  dialog(page).getByRole("combobox", { name: "Find or add" });
const tray = (page: Page) =>
  dialog(page).getByRole("region", { name: "Added just now" });
const rows = (page: Page) => tray(page).getByRole("listitem");
const keepAdding = (page: Page) =>
  dialog(page).getByRole("switch", { name: "Keep adding" });
const addButton = (page: Page) =>
  dialog(page).getByRole("button", { name: /^Add to / });

const fox = "9780140328721";
const hobbit = "9780547928227";
const teepalast = "9783442492114";

async function openCard(page: Page, isbn: string) {
  await field(page).fill(isbn);
  // The scanner's Enter, kept until the catalogues have answered.
  await field(page).press("Enter");
  await expect(addButton(page)).toBeVisible();
}

async function start(page: Page) {
  await page.goto("/library");
  await find(page, "");
}

/** The tray is one line on a phone until it is unfolded. */
async function unfold(page: Page) {
  const line = tray(page).getByRole("button", { name: /^Added just now/ });
  if (
    (await line.isVisible()) &&
    (await line.getAttribute("aria-expanded")) === "false"
  ) {
    await line.click();
  }
}

async function addKept(page: Page, isbn: string) {
  await openCard(page, isbn);
  if ((await keepAdding(page).getAttribute("aria-checked")) === "false") {
    await keepAdding(page).click();
  }
  await addButton(page).click();
  await expect(field(page)).toBeFocused();
}

const books = async (page: Page) =>
  (await (await page.request.get("/api/v1/books")).json()).items;

const book = async (page: Page, id: string) =>
  (await page.request.get(`/api/v1/books/${id}`)).json();

/** Answers of `POST /api/v1/books` wait for `release`. */
async function holdAdds(page: Page, refuse = false) {
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  let first = true;
  await page.route("**/api/v1/books", async (route) => {
    if (route.request().method() !== "POST" || !first) return route.fallback();
    first = false;
    await released;
    if (refuse) {
      return route.fulfill({
        status: 500,
        json: { code: "internal", message: "No" },
      });
    }
    return route.fallback();
  });
  return release;
}

test("two books in a row keep the place and not the note", async ({ page }) => {
  await setupAdmin(page);
  const res = await page.request.post("/api/v1/locations", {
    data: { name: "Big shelf", parentId: null },
  });
  expect(res.status()).toBe(201);
  await start(page);

  await openCard(page, fox);
  await expect(keepAdding(page)).not.toBeChecked();
  await keepAdding(page).click();
  await dialog(page).getByRole("button", { name: "Another place" }).click();
  await page.getByRole("treeitem", { name: "Big shelf" }).click();
  await dialog(page).getByText("More", { exact: true }).click();
  await dialog(page).getByRole("textbox", { name: "Note" }).fill("a gift");
  // Two presses before the card can leave.
  await dialog(page)
    .getByRole("button", { name: "Add to Big shelf" })
    .evaluate((button: HTMLElement) => {
      button.click();
      button.click();
    });

  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveValue("");
  await expect(field(page)).toHaveAttribute(
    "placeholder",
    "Next one: title or ISBN",
  );
  await expect(dialog(page).getByRole("status").first()).toHaveText(
    "Fantastic Mr. Fox is on Big shelf",
  );
  await unfold(page);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText("On Big shelf");

  await openCard(page, teepalast);
  await expect(keepAdding(page)).toBeChecked();
  await dialog(page).getByText("More", { exact: true }).click();
  await expect(dialog(page).getByRole("textbox", { name: "Note" })).toHaveValue(
    "",
  );
  await dialog(page).getByRole("button", { name: "Add to Big shelf" }).click();

  await unfold(page);
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first()).toContainText("Teepalast");
  await expect.poll(async () => (await books(page)).length).toBe(2);

  // Closing empties the tray and forgets the switch.
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
  await find(page, "");
  await expect(tray(page)).toHaveCount(0);
  await openCard(page, hobbit);
  await expect(keepAdding(page)).not.toBeChecked();
});

test("the scanner's Enter while the last book is still sent", async ({
  page,
}) => {
  await setupAdmin(page);
  const release = await holdAdds(page);
  await start(page);
  await addKept(page, fox);

  await page.keyboard.type(teepalast);
  await page.keyboard.press("Enter");
  await expect(addButton(page)).toBeVisible();
  await unfold(page);
  await expect(rows(page)).toContainText("Adding");
  release();

  // The first answer comes late and leaves the second card alone.
  await unfold(page);
  await expect(rows(page).getByRole("button", { name: /^Undo/ })).toBeVisible();
  await expect(
    dialog(page).getByRole("heading", { name: /Teepalast/ }),
  ).toBeVisible();
  await addButton(page).click();
  await unfold(page);
  await expect(rows(page)).toHaveCount(2);
  await expect.poll(async () => (await books(page)).length).toBe(2);
});

test("a refusal stands in the tray at its book and can be tried again", async ({
  page,
}) => {
  await setupAdmin(page);
  const release = await holdAdds(page, true);
  await start(page);
  await addKept(page, fox);
  release();

  await expect(dialog(page).getByRole("status").first()).toContainText(
    "Fantastic Mr. Fox",
  );
  const again = rows(page).getByRole("button", { name: /^Try again/ });
  await expect(again).toBeVisible();
  await again.click();
  const undo = rows(page).getByRole("button", { name: /^Undo/ });
  await expect(undo).toBeVisible();
  await expect(rows(page)).toHaveCount(1);
  expect(await books(page)).toHaveLength(1);
});

test("a refused book that is added anew takes the place of its row", async ({
  page,
}) => {
  await setupAdmin(page);
  const release = await holdAdds(page, true);
  await start(page);
  await addKept(page, fox);
  release();
  await expect(
    rows(page).getByRole("button", { name: /^Try again/ }),
  ).toBeVisible();

  await addKept(page, fox);
  await expect(rows(page).getByRole("button", { name: /^Undo/ })).toBeVisible();
  await expect(rows(page)).toHaveCount(1);
  expect(await books(page)).toHaveLength(1);
});

test("a double click adds one book and keeps the window", async ({ page }) => {
  await setupAdmin(page);
  await start(page);
  await openCard(page, fox);
  await keepAdding(page).click();
  await addButton(page).dblclick();
  await expect(field(page)).toBeFocused();
  await unfold(page);
  await expect(rows(page).getByRole("button", { name: /^Undo/ })).toHaveCount(
    1,
  );
  await expect(field(page)).toBeVisible();
  expect(await books(page)).toHaveLength(1);
});

test("three Undos each take back their own book", async ({ page }) => {
  await setupAdmin(page);
  await start(page);
  for (const isbn of [fox, teepalast, hobbit]) await addKept(page, isbn);
  await unfold(page);
  await expect(rows(page).getByRole("button", { name: /^Undo/ })).toHaveCount(
    3,
  );
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/v1/books/remove", async (route) => {
    await released;
    await route.fallback();
  });
  for (const row of [1, 0, 2]) {
    await rows(page).nth(row).getByRole("button", { name: /^Undo/ }).click();
  }
  release();

  await expect(tray(page)).toHaveCount(0);
  await expect(field(page)).toBeFocused();
  await expect.poll(async () => (await books(page)).length).toBe(0);
});

test("the focus goes to the next row's Undo, then to the field", async ({
  page,
}) => {
  await setupAdmin(page);
  await start(page);
  await addKept(page, fox);
  await addKept(page, teepalast);
  await unfold(page);
  const undo = rows(page).getByRole("button", { name: /^Undo/ });
  await expect(undo).toHaveCount(2);
  await undo.first().focus();
  await page.keyboard.press("Enter");
  await expect(rows(page)).toHaveCount(1);
  await expect(undo).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(tray(page)).toHaveCount(0);
  await expect(field(page)).toBeFocused();
});

test("a copy lent since stays and says so", async ({ page }) => {
  await setupAdmin(page);
  await start(page);
  await addKept(page, fox);
  await unfold(page);
  const undo = rows(page).getByRole("button", { name: /^Undo/ });
  await expect(undo).toBeVisible();
  const [added] = await books(page);
  const [copy] = (await book(page, added.id)).copies;
  await lendCopy(page, copy.id, await createContact(page, "Lena"));

  await undo.click();
  await expect(rows(page)).toContainText("stays in the library");
  await expect(undo).toHaveCount(0);
  await expect(field(page)).toBeFocused();
});

test("switched off again, the card stays and the tray remains", async ({
  page,
}) => {
  await setupAdmin(page);
  await createBook(page, { title: "Solaris", copy: {} });
  await start(page);
  await addKept(page, fox);
  await openCard(page, teepalast);
  await keepAdding(page).click();
  await addButton(page).click();

  await expect(
    dialog(page).getByRole("heading", { name: /is in your library/ }),
  ).toBeFocused();
  await expect(
    dialog(page).getByRole("button", { name: "Add another" }),
  ).toBeVisible();
  await unfold(page);
  await expect(rows(page)).toHaveCount(1);
});

test("closed while sending, the message comes as a toast", async ({ page }) => {
  await setupAdmin(page);
  const release = await holdAdds(page);
  await start(page);
  await addKept(page, fox);
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
  release();

  await expect(
    toasts(page).getByText("Fantastic Mr. Fox is in your library"),
  ).toBeVisible();
  await find(page, "");
  await expect(tray(page)).toHaveCount(0);
});

test("an Undo in the toast that fails says so and can be tried again", async ({
  page,
}) => {
  await setupAdmin(page);
  const release = await holdAdds(page);
  await start(page);
  await addKept(page, fox);
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
  release();
  const undo = toasts(page).getByRole("button", { name: "Undo" });
  await expect(undo).toBeVisible();

  await page.route("**/api/v1/books/remove", (route) => route.abort(), {
    times: 1,
  });
  await undo.click();
  await toasts(page).getByRole("button", { name: "Try again" }).click();
  await expect.poll(() => books(page)).toHaveLength(0);
});
