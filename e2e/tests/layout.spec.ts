import type { Page } from "@playwright/test";
import { createBook } from "../catalogue.ts";
import { createMember, expect, setupAdmin, test } from "../fixtures.ts";
import { finishBook, signIn, today } from "../reading.ts";

test("the tab bar replaces the sidebar at phone size", async ({
  page,
  isMobile,
}) => {
  await setupAdmin(page);
  await page.goto("/library");
  const nav = page.getByRole("navigation");
  const addBook = nav.getByRole("link", { name: "Add book" });

  if (isMobile) {
    await expect(addBook).toBeVisible();
    await expect(nav.getByRole("link", { name: "Locations" })).toHaveCount(0);
    await expect(nav.getByText("Add book")).toHaveCount(0);
  } else {
    await expect(nav.getByRole("link", { name: "Locations" })).toBeVisible();
    await expect(nav.getByText("Add book")).toBeVisible();
  }

  await addBook.click();
  await expect(page.getByRole("dialog", { name: "Add a book" })).toBeVisible();
});

/** The phone page must fit its width: nothing may push it sideways. */
async function expectNoSidewaysScroll(page: Page) {
  const fits = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
  expect(fits).toBe(true);
}

test("a long unbroken title does not make pages scroll sideways", async ({
  page,
  isMobile,
  playwright,
  baseURL,
}) => {
  await setupAdmin(page);
  const title = "Unbreakable".repeat(28).slice(0, 300);
  const book = await createBook(page, { title, copy: {} });

  // Another member finishes the book, so it appears in the Household feed.
  const member = await createMember(page);
  const ben = await playwright.request.newContext({ baseURL });
  await signIn(ben, member);
  await finishBook(ben, book.id, today());
  await ben.dispose();

  await page.goto("/household");
  await expect(
    page.getByRole("list", { name: "Recent activity" }),
  ).toContainText(title);
  if (isMobile) await expectNoSidewaysScroll(page);

  await page.goto("/library");
  await expect(page.getByText(title).first()).toBeVisible();
  if (isMobile) await expectNoSidewaysScroll(page);

  await page.goto(`/books/${book.id}`);
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  if (isMobile) await expectNoSidewaysScroll(page);
});
