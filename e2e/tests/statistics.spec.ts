import type { Page } from "@playwright/test";
import { createBook } from "../catalogue.ts";
import { createMember, expect, setupAdmin, test } from "../fixtures.ts";
import {
  addProgress,
  addTimeProgress,
  finishBook,
  setStatus,
  signIn,
  today,
} from "../reading.ts";

const tile = (page: Page, name: string, value: string) =>
  page
    .getByRole("region", { name, exact: true })
    .getByText(value, { exact: true });

test("statistics for a member and the household", async ({
  page,
  playwright,
  baseURL,
}) => {
  await setupAdmin(page);
  const year = new Date().getFullYear();
  const owned = await createBook(page, {
    title: "Stoner",
    pageCount: 300,
    copy: {},
  });
  const outside = await createBook(page, {
    title: "Kindred",
    pageCount: 200,
    wantToRead: true,
  });
  const current = await createBook(page, {
    title: "Dune",
    pageCount: 100,
    copy: {},
  });
  await finishBook(page.request, owned.id, `${year}-01-10`);
  await finishBook(page.request, outside.id, `${year}-01-20`);
  await setStatus(page.request, current.id, "reading");
  await addProgress(page.request, current.id, `${year}-01-05`, 40);

  const member = await createMember(page);
  const ben = await playwright.request.newContext({ baseURL });
  await signIn(ben, member);
  await finishBook(ben, owned.id, `${year}-02-03`);
  await ben.dispose();

  await page.goto("/statistics");
  await expect(page.getByText(`What Mara read in ${year}`)).toBeVisible();
  await expect(tile(page, "Books finished", "2")).toBeVisible();
  await expect(tile(page, "Pages read", "540")).toBeVisible();
  await expect(tile(page, "From outside the library", "1")).toBeVisible();

  const perMonth = page.getByRole("region", {
    name: "Books finished per month",
  });
  await perMonth.getByRole("button", { name: "View as table" }).click();
  await expect(perMonth.getByRole("row", { name: "January" })).toContainText(
    "2",
  );

  await page
    .getByRole("group", { name: "Whose reading" })
    .getByRole("button", { name: "Household" })
    .click();
  await expect(
    page.getByText(`What the household read in ${year}`),
  ).toBeVisible();
  await expect(tile(page, "Books finished", "3")).toBeVisible();
  await expect(tile(page, "Pages read", "840")).toBeVisible();
  await expect(perMonth.getByRole("row", { name: "February" })).toContainText(
    "1",
  );
  await expect(
    page.getByRole("region", { name: "Books finished per year" }),
  ).toContainText("All time: 3 books.");
});

test("time listened shows once there is some", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Dune",
    pageCount: 100,
    duration: 36_000_000,
    copy: {},
  });
  await setStatus(page.request, book.id, "reading");
  await addProgress(page.request, book.id, today(), 40);

  await page.goto("/statistics");
  await expect(tile(page, "Pages read", "40")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Time listened", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "Hours listened per month" }),
  ).toHaveCount(0);

  // Seconds show in the tile, but a chart of nothing but zeros stays away.
  await addTimeProgress(page.request, book.id, today(), 8_000);
  await page.reload();
  await expect(tile(page, "Time listened", "0 min")).toBeVisible();
  await expect(
    page.getByRole("region", { name: /listened per month/ }),
  ).toHaveCount(0);

  await addTimeProgress(page.request, book.id, today(), 1_800_000);
  await page.reload();
  await expect(tile(page, "Time listened", "30 min")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Minutes listened per month" }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Hours listened per month" }),
  ).toHaveCount(0);

  await addTimeProgress(page.request, book.id, today(), 10_800_000);
  await page.reload();
  await expect(tile(page, "Time listened", "3 h 0 min")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Hours listened per month" }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Minutes listened per month" }),
  ).toHaveCount(0);
});
