import type { Locator } from "@playwright/test";
import { createBook, importAudiobook } from "../catalogue.ts";
import { december, expect, setupAdmin, stopClock, test } from "../fixtures.ts";
import { lendCopy } from "../loans.ts";
import { finishBook, setStatus } from "../reading.ts";

const height = async (target: Locator) => (await target.boundingBox())?.height;

// Below 48rem the app takes a screen for a touch screen.
test.use({ viewport: { width: 390, height: 844 } });

test("Today's, the Journal's, People's and the player's buttons are 44 px tall", async ({
  page,
  audiobookDir,
}) => {
  await stopClock(page, december);
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Dune",
    pageCount: 300,
    copy: {},
  });
  await setStatus(page.request, book.id, "reading", "2026-01-01");
  const done = await createBook(page, { title: "Emma", copy: {} });
  await setStatus(page.request, done.id, "reading", "2026-01-01");
  await finishBook(page.request, done.id, "2026-02-01");
  const lent = await lendCopy(page, done.copies[0]?.id ?? "", { name: "Lena" });
  const spoken = await importAudiobook(page, audiobookDir, "Spoken", [
    "01 one.mp3",
  ]);

  await page.goto("/today");
  await page.getByRole("button", { name: /^I am on page: 0/ }).click();
  await page.getByRole("textbox", { name: "I am on page" }).fill("10");
  await page.keyboard.press("Enter");
  expect(
    await height(page.getByRole("button", { name: "Undo" })),
  ).toBeGreaterThanOrEqual(44);

  await page.goto("/journal");
  const year = page.getByRole("button", { name: "2026: 1 book" });
  await expect(year).toBeVisible();
  const row = await year.evaluate((e) =>
    Number.parseFloat(getComputedStyle(e, "::after").height),
  );
  expect(row).toBeGreaterThanOrEqual(44);

  await page.goto("/people");
  expect(
    await height(page.getByRole("link", { name: "Everything that came back" })),
  ).toBeGreaterThanOrEqual(44);

  await page.goto(`/people/${lent.contact.id}`);
  expect(
    await height(page.getByRole("button", { name: "Rename Lena" })),
  ).toBeGreaterThanOrEqual(44);

  await page.goto(`/books/${spoken.id}`);
  await page.getByRole("button", { name: "Listen", exact: true }).click();
  expect(
    await height(
      page.getByRole("button", { name: /^Show the player controls/ }),
    ),
  ).toBeGreaterThanOrEqual(44);
});
