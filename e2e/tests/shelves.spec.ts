import type { Page } from "@playwright/test";
import { createBook, createCopy, createLocation } from "../catalogue.ts";
import { expect, setupAdmin, test } from "../fixtures.ts";
import { lendCopy } from "../loans.ts";

const shelf = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true });

/** Dune in the study, and its second copy in the bedroom lent to Lena. */
async function seed(page: Page) {
  await setupAdmin(page);
  const bedroom = await createLocation(page, "Bedroom");
  const living = await createLocation(page, "Living room");
  const big = await createLocation(page, "Big shelf", living.id);
  const study = await createLocation(page, "Study");
  const dune = await createBook(page, {
    title: "Dune",
    pageCount: 600,
    copy: { locationId: study.id },
  });
  const both = await createCopy(page, dune.id, { locationId: bedroom.id });
  const second = both.copies.find(({ id }) => id !== dune.copies[0]?.id);
  await lendCopy(page, second?.id ?? "", { name: "Lena" });
  return { bedroom, living, big, study, dune, first: dune.copies[0]?.id };
}

test("books stand on their shelves, and a lent one leaves its gap", async ({
  page,
}) => {
  await seed(page);
  await page.goto("/library?view=shelves");

  await expect(
    shelf(page, "Study").getByRole("link", { name: "Dune" }),
  ).toBeVisible();
  await expect(shelf(page, "Bedroom")).toContainText("Lena has it");
  await expect(shelf(page, "Living room, Big shelf")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Living room", exact: true }),
  ).toBeVisible();

  // The choice takes the view out of the address and stays.
  await page.getByRole("button", { name: "Covers" }).click();
  await expect(page).toHaveURL(/\/library$/);
  await page.getByRole("button", { name: "Shelves" }).click();
  await page.reload();
  await expect(shelf(page, "Study")).toBeVisible();

  await shelf(page, "Study").getByRole("link", { name: "Dune" }).click();
  await expect(page).toHaveURL(/\/books\//);
});

test("a shelf of 800 books draws them as they are reached", async ({
  page,
}) => {
  test.slow();
  await setupAdmin(page);
  const study = await createLocation(page, "Study");
  const titles = Array.from(
    { length: 800 },
    (_, n) => `Book ${String(n + 1).padStart(3, "0")}`,
  );
  for (let at = 0; at < titles.length; at += 20) {
    await Promise.all(
      titles
        .slice(at, at + 20)
        .map((title) =>
          createBook(page, { title, copy: { locationId: study.id } }),
        ),
    );
  }
  await page.goto("/library?view=shelves");

  const books = page.getByRole("list", { name: "Study, 800 books" });
  const drawn = books.getByRole("link");
  await expect(drawn.first()).toBeVisible();
  expect(await drawn.count()).toBeLessThan(200);
  await expect(books.getByRole("listitem").first()).toHaveAttribute(
    "aria-setsize",
    "800",
  );

  await drawn.first().focus();
  await page.keyboard.press("End");
  const last = books.getByRole("link", { name: "Book 800" });
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport();
  await page.keyboard.press("ArrowLeft");
  await expect(books.getByRole("link", { name: "Book 799" })).toBeFocused();
});
