import { join } from "node:path";
import type { Page } from "@playwright/test";
import {
  copyWithAlbum,
  copyWithToneTags,
} from "../../apps/server/src/test/audio.ts";
import { createBook } from "../catalogue.ts";
import {
  contentsRow,
  expect,
  openSettings,
  setupAdmin,
  test,
} from "../fixtures.ts";

/** The stub's search finds its book for any author, which would ask for a decision. */
const findNothing = (page: Page) =>
  page.route("**/api/v1/uploads/import-*/lookup*", (route) =>
    route.fulfill({
      json: { foundBy: null, match: null, candidates: [], doubtfulIsbns: [] },
    }),
  );

const showReady = (page: Page) =>
  page
    .getByRole("region", { name: /ready\.$/ })
    .getByRole("button", { name: "Show the list" })
    .click();

const importButton = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

const arrived = (page: Page, count: number) =>
  page.getByRole("heading", {
    name: `${count} new book${count === 1 ? "" : "s"} in your library`,
  });

function fillImportFolder(audiobookDir: string) {
  const importDir = join(audiobookDir, "_import");
  copyWithToneTags(
    "cover.m4b",
    join(importDir, "Guards [B000000000]", "Guards.m4b"),
    { SERIES: "Discworld", PART: "8", LANGUAGE: "English" },
    { "©nam": "Guards! Guards!" },
  );
  for (const name of ["01 one.mp3", "02 two.mp3"]) {
    copyWithAlbum(name, join(importDir, "Ann", "Emma", name), "Emma");
  }
}

test("audiobooks in the import folder go into the library at once", async ({
  page,
  audiobookDir,
}) => {
  await setupAdmin(page);
  await findNothing(page);
  fillImportFolder(audiobookDir);

  await page.goto("/library");
  await openSettings(page, "Files");
  await page.getByRole("link", { name: "Look through the audiobooks" }).click();
  await expect(
    page.getByRole("heading", { name: "Import audiobooks" }),
  ).toBeVisible();
  await showReady(page);
  const guards = page
    .getByRole("listitem")
    .filter({ hasText: "Guards! Guards!" });
  await expect(guards).toContainText("Book 8 of Discworld");
  await expect(guards).toContainText("1 file");
  await expect(
    page.getByRole("listitem").filter({ hasText: "Emma" }),
  ).toContainText("2 files");

  await importButton(page, "Import 2 books").click();
  await expect(arrived(page, 2)).toBeVisible();
  await page.getByRole("link", { name: "Look at them" }).click();
  await expect(page.getByRole("link", { name: /Emma/ })).toBeVisible();
  await page.getByRole("link", { name: /Guards! Guards!/ }).click();
  await expect(contentsRow(page, "Audiobook")).toBeVisible();
});

test("a skipped audiobook stays in the import folder", async ({
  page,
  audiobookDir,
}) => {
  await setupAdmin(page);
  await findNothing(page);
  fillImportFolder(audiobookDir);

  // The audiobook tab of "Add a book" leads there as well.
  await page.goto("/library?add=true");
  const dialog = page.getByRole("dialog", { name: "Add a book" });
  await dialog.getByRole("tab", { name: "Upload a file" }).click();
  await dialog.getByRole("link", { name: /^Many audiobooks/ }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/settings\/import-audiobooks$/);

  await showReady(page);
  await page.getByRole("button", { name: "Leave it out: Emma" }).click();
  await importButton(page, "Import 1 book").click();
  await expect(arrived(page, 1)).toBeVisible();
  await page.getByRole("button", { name: "Back to the rest" }).click();
  await showReady(page);
  await expect(
    page.getByRole("listitem").filter({ hasText: "Emma" }),
  ).toContainText("Left out");
  await expect(
    page.getByRole("listitem").filter({ hasText: "Guards" }),
  ).toBeHidden();
});

/** Der Vorleser, the book that the stub's search finds. */
function placeVorleser(audiobookDir: string, author: string) {
  copyWithToneTags(
    "cover.m4b",
    join(audiobookDir, "_import", "vorleser.m4b"),
    {},
    { "©nam": "Der Vorleser", "©alb": "Der Vorleser", "©ART": author },
  );
}

const fetchDetails = {
  name: "Fetch the details of Der Vorleser from the catalogues",
};

test("an audiobook takes from the catalogues what its files leave out", async ({
  page,
  audiobookDir,
}) => {
  await setupAdmin(page);
  placeVorleser(audiobookDir, "Bernhard Schlink");

  await page.goto("/settings/import-audiobooks");
  await showReady(page);
  const row = page.getByRole("listitem").filter({ hasText: "vorleser.m4b" });
  await expect(row).toContainText("Found by title and author.");
  await expect(row).toContainText("Catalogues");
  await expect(row).not.toContainText("genre");

  await page
    .getByRole("button", { name: "Back to the details from the file" })
    .click();
  await expect(row).toContainText("Missing: description, genre");
  await page.getByRole("button", fetchDetails).click();
  await expect(row).toContainText("Found by title and author.");

  await importButton(page, "Import 1 book").click();
  await expect(arrived(page, 1)).toBeVisible();
  await page.getByRole("link", { name: "Look at them" }).click();
  await page.getByText("Der Vorleser").first().click();
  await expect(contentsRow(page, "Audiobook")).toBeVisible();
  await expect(page.getByText("Novel").first()).toBeVisible();
});

test("an audiobook the catalogues are unsure of is chosen from what they find", async ({
  page,
  audiobookDir,
}) => {
  await setupAdmin(page);
  placeVorleser(audiobookDir, "Unknown");

  await page.goto("/settings/import-audiobooks");
  await page
    .getByRole("listitem")
    .filter({ hasText: "could be one of these" })
    .getByRole("button", { name: /9783257229530/ })
    .click();
  await showReady(page);
  const row = page.getByRole("listitem").filter({ hasText: "vorleser.m4b" });
  await expect(row).toContainText("Catalogues");
  // The files' author stays, whatever the edition says.
  await expect(row).toContainText("Unknown");
});

test("the link to the import page holds still while the folder's list loads", async ({
  page,
  audiobookDir,
  isMobile,
}) => {
  test.skip(!isMobile, "On a wide screen the centred dialog moves as it grows");
  await setupAdmin(page);
  fillImportFolder(audiobookDir);
  const list = Promise.withResolvers<void>();
  await page.route("**/api/v1/uploads/import", async (route) => {
    await list.promise;
    await route.continue();
  });

  await page.goto("/library?add=true");
  const dialog = page.getByRole("dialog", { name: "Add a book" });
  await dialog.getByRole("tab", { name: "Upload a file" }).click();
  await dialog.getByRole("link", { name: /^Many audiobooks/ }).hover();
  // A click counts only when press and release land on the same element.
  await page.mouse.down();
  list.resolve();
  await expect(dialog.getByRole("button", { name: /^Ann/ })).toBeVisible();
  await page.mouse.up();
  await expect(page).toHaveURL(/\/settings\/import-audiobooks$/);
});

test("an audiobook joins the book of the library that it belongs to", async ({
  page,
  audiobookDir,
}) => {
  await setupAdmin(page);
  await findNothing(page);
  await createBook(page, {
    title: "Der Vorleser",
    authors: ["Bernhard Schlink"],
    copy: {},
  });
  fillImportFolder(audiobookDir);
  placeVorleser(audiobookDir, "Bernhard Schlink");
  await page.goto("/settings/import-audiobooks");
  await showReady(page);
  await expect(
    page.getByRole("listitem").filter({ hasText: "vorleser.m4b" }),
  ).toContainText("Add to “Der Vorleser”");
  await importButton(page, "Import 3 books").click();
  await expect(arrived(page, 3)).toBeVisible();
  const res = await page.request.get("/api/v1/books?q=Vorleser");
  expect((await res.json()).items).toHaveLength(1);
});
