import type { Page } from "@playwright/test";
import { createBook } from "../catalogue.ts";
import { expect, find, setLanguage, setupAdmin, test } from "../fixtures.ts";

const dialog = (page: Page) =>
  page.getByRole("dialog", { name: "Find or add" });
const field = (page: Page) =>
  dialog(page).getByRole("combobox", { name: "Find or add" });
const option = (page: Page, name: string | RegExp) =>
  dialog(page).getByRole("option", { name });
const marked = (page: Page) =>
  field(page).evaluate((input) => {
    const id = input.getAttribute("aria-activedescendant");
    return document.getElementById(`${id}-label`)?.textContent ?? null;
  });
const addWindow = (page: Page) =>
  page.getByRole("dialog", { name: "Add a book" });

const dune = { title: "Dune", authors: ["Frank Herbert"], copy: {} };

test("Ctrl K on a book's page finds a book and Enter opens it", async ({
  page,
}) => {
  await setupAdmin(page);
  await createBook(page, dune);
  const other = await createBook(page, { title: "Solaris", copy: {} });
  await page.goto(`/books/${other.id}`);
  await expect(page.getByRole("heading", { name: "Solaris" })).toBeVisible();

  await page.keyboard.press("ControlOrMeta+k");
  await expect(field(page)).toBeFocused();
  await field(page).fill("dune");
  await expect(option(page, "Dune")).toBeVisible();
  await page.keyboard.press("Enter");

  await expect(dialog(page)).toBeHidden();
  await expect(page.getByRole("heading", { name: "Dune" })).toBeVisible();
  await expect(page.getByRole("main")).toBeFocused();
});

test("an empty field has what can be done, and Escape gives the focus back", async ({
  page,
}) => {
  await setupAdmin(page);
  await createBook(page, dune);
  await page.goto("/library");
  const button = page.getByRole("button", { name: "Find or add" });
  await button.click();

  await expect(option(page, "Lend a book")).toBeVisible();
  await expect(option(page, "Enter a book by hand")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
  await expect(button).toBeFocused();
});

test("finds people by the start of their name", async ({ page }) => {
  await setupAdmin(page);
  const res = await page.request.post("/api/v1/contacts", {
    data: { name: "Lena" },
  });
  expect(res.status()).toBe(201);
  await page.goto("/library");

  await find(page, "le");
  await option(page, "Lena").click();
  await expect(page.getByRole("heading", { name: "Lena" })).toBeVisible();
});

test("offers that come late do not move the marked row", async ({ page }) => {
  await setupAdmin(page);
  await createBook(page, { title: "Der Vorleser und ich", copy: {} });
  await page.route("**/api/v1/metadata/search?*", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    await route.fallback();
  });
  await page.goto("/library");
  await find(page, "Der Vorleser");

  await expect(option(page, "Der Vorleser und ich")).toBeVisible();
  await expect(
    dialog(page).getByText("Looking in the catalogues"),
  ).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowUp");
  expect(await marked(page)).toBe("Der Vorleser und ich");
  await expect(
    dialog(page).getByRole("group", { name: "Add to your library" }),
  ).toBeVisible();
  expect(await marked(page)).toBe("Der Vorleser und ich");
});

test("after adding an offered book the field is back with its text", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/library");
  await find(page, "9780140328721");

  await option(page, /^Fantastic Mr\. Fox/).click();
  await expect(addWindow(page)).toContainText("Fantastic Mr. Fox");
  await addWindow(page)
    .getByRole("button", { name: "Add", exact: true })
    .click();

  await expect(field(page)).toHaveValue("9780140328721");
  await expect(field(page)).toBeFocused();
  await expect(option(page, /^Fantastic Mr\. Fox/)).toHaveCount(1);
  await expect(
    dialog(page).getByRole("group", { name: "In your library" }),
  ).toBeVisible();
});

test("a wish added from one's own page goes on the wishlist", async ({
  page,
}) => {
  await setupAdmin(page);
  const res = await page.request.get("/api/v1/session");
  const { user } = await res.json();
  await page.goto(`/people/home/${user.id}`);
  await page.getByRole("button", { name: "Add a wish" }).click();
  await field(page).fill("9780140328721");
  await option(page, /^Fantastic Mr\. Fox/).click();

  await expect(page).toHaveURL(/own=reading-list/);
});

test("a search with a typo suggests the book that was meant", async ({
  page,
}) => {
  await setupAdmin(page);
  await createBook(page, {
    title: "Harry Potter and the Sorcerer's Stone",
    authors: ["J. K. Rowling"],
    copy: {},
  });
  await page.route("**/api/v1/metadata/search?*", (route) =>
    route.fulfill({ json: { items: [] } }),
  );
  await page.goto("/library");
  await find(page, "harry poter");

  await expect(
    dialog(page).getByRole("group", { name: "Did you mean:" }),
  ).toBeVisible();
  await expect(option(page, "Enter it by hand")).toBeVisible();
  await option(page, /^Harry Potter/).click();
  await expect(
    page.getByRole("heading", { name: /Harry Potter/ }),
  ).toBeVisible();
});

test("without the catalogues the book is entered by hand", async ({ page }) => {
  await setupAdmin(page);
  await page.route("**/api/v1/metadata/search?*", (route) => route.abort());
  await page.goto("/library");
  await find(page, "Emma");

  await expect(
    dialog(page).getByRole("group", {
      name: "The catalogues do not answer. Enter it by hand.",
    }),
  ).toBeVisible();
  await option(page, "Enter it by hand").click();
  await expect(
    addWindow(page).getByLabel("Title", { exact: true }),
  ).toHaveValue("Emma");
});

test("the search in the Library's address opens the field", async ({
  page,
}) => {
  await setupAdmin(page);
  await createBook(page, dune);
  await page.goto("/library?q=herbert");
  await page.getByRole("button", { name: "Search “herbert”: change" }).click();
  await expect(field(page)).toHaveValue("herbert");
});

test("the German field fits a phone", async ({ page }) => {
  await setupAdmin(page);
  await setLanguage(page, "de");
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto("/library");
  await page.getByRole("button", { name: "Finden oder hinzufügen" }).click();

  const input = page.getByRole("combobox", { name: "Finden oder hinzufügen" });
  await expect(input).toHaveAttribute(
    "placeholder",
    "Titel, Autor, Person oder ISBN",
  );
  await expect(input).toHaveAttribute("enterkeyhint", "search");
  expect(
    await page
      .getByRole("dialog")
      .evaluate((box) => box.scrollWidth <= box.clientWidth),
  ).toBe(true);
});

test("a command opens the window to lend, and Escape gives the focus back", async ({
  page,
}) => {
  await setupAdmin(page);
  await createBook(page, dune);
  await page.goto("/library");
  await page.getByRole("button", { name: "Find or add" }).click();
  await option(page, "Lend a book").click();

  await expect(page.getByRole("dialog", { name: "Which book?" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Find or add" })).toBeFocused();
});
