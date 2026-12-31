import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { buildEpub } from "../../apps/server/src/test/epub.ts";
import { addFile } from "../catalogue.ts";
import { createMember, expect, setupAdmin, test } from "../fixtures.ts";
import { signIn } from "../reading.ts";

const api = "**/api/v1/file-patterns";
const stored = {
  ebook: "{author_sort}/{title}",
  audiobook: "{author_sort}/{title}",
  tracks: "{author_sort}/{title}/{track}{ - track_title}",
};

const radio = (page: Page, name: string) =>
  page.getByRole("radio", { name, exact: true });
const field = (page: Page, name = "E-books") =>
  page.getByRole("textbox", { name, exact: true });
const save = (page: Page) =>
  page.getByRole("button", { name: "Save", exact: true });
const words = (page: Page) =>
  page.getByRole("dialog", { name: "Insert a word" });

async function openPage(page: Page) {
  await page.goto("/settings/files");
  await expect(radio(page, "Author / Title")).toBeVisible();
}

async function createDune(page: Page) {
  const book = { title: "Dune Messiah", authors: ["Frank Herbert"] };
  const res = await page.request.post("/api/v1/books", {
    data: { ...book, seriesName: "Dune", seriesPosition: 2, copy: {} },
  });
  expect(res.status()).toBe(201);
  const { id } = await res.json();
  await addFile(page, id, {
    name: "messiah.epub",
    mimeType: "application/epub+zip",
    buffer: Buffer.from(buildEpub(book)),
  });
  return id as string;
}

test("an admin moves an e-book into a folder for its series", async ({
  page,
  ebookDir,
}) => {
  await setupAdmin(page);
  const bookId = await createDune(page);
  await openPage(page);
  await expect(radio(page, "Author / Title")).toBeChecked();
  await expect(save(page)).toBeDisabled();

  await radio(page, "Author / Series / Title").check();
  await save(page).click();
  const dialog = page.getByRole("dialog", { name: "Move 1 e-book?" });
  await expect(dialog).toContainText("Herbert, Frank/Dune Messiah.epub");
  await expect(dialog).toContainText(
    "Herbert, Frank/Dune/02 - Dune Messiah.epub",
  );
  await dialog.getByRole("button", { name: "Save and move" }).click();

  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expect(save(page)).toBeDisabled();
  const moved = "Herbert, Frank/Dune/02 - Dune Messiah.epub";
  expect(existsSync(join(ebookDir, moved))).toBe(true);
  await page.goto(`/books/${bookId}`);
  await expect(page.getByText("02 - Dune Messiah.epub")).toBeVisible();
});

test("an admin writes own patterns with the list of words", async ({
  page,
}) => {
  await setupAdmin(page);
  await openPage(page);
  await radio(page, "Own patterns").check();

  await field(page).fill("{autor}/{title}");
  await expect(field(page)).toHaveAccessibleDescription(
    "There is no word {autor}.",
  );
  await expect(save(page)).toBeDisabled();
  await page.getByRole("button", { name: "Use {author}" }).click();
  await expect(field(page)).toHaveValue("{author}/{title}");

  for (let i = 0; i < "{title}".length; i++) {
    await field(page).press("ArrowLeft");
  }
  await page.getByRole("button", { name: "Insert a word E-books" }).click();
  await words(page).getByRole("button", { name: "{year}" }).click();
  await expect(field(page)).toBeFocused();
  await page.keyboard.type(" - ");
  await expect(field(page)).toHaveValue("{author}/{year} - {title}");

  // No file is there to move, so nothing is asked.
  await save(page).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.reload();
  await expect(radio(page, "Own patterns")).toBeChecked();
  await expect(field(page)).toHaveValue("{author}/{year} - {title}");
});

test("a member is sent to the library", async ({ page, context }) => {
  await setupAdmin(page);
  const member = await createMember(page);
  await context.clearCookies();
  await signIn(page.request, member);
  await page.goto("/settings/files");
  await expect(page).toHaveURL(/\/library$/);
});

test("the page fits a phone", async ({ page }) => {
  const width = 390;
  await page.setViewportSize({ width, height: 844 });
  await setupAdmin(page);
  await openPage(page);
  await radio(page, "Own patterns").check();
  await page.getByRole("button", { name: "Preview" }).click();
  await page
    .getByRole("button", {
      name: "Insert a word Audiobooks in several files",
    })
    .click();

  const box = await words(page).boundingBox();
  expect(box?.x).toBeGreaterThanOrEqual(0);
  expect((box?.x ?? 0) + (box?.width ?? width)).toBeLessThanOrEqual(width);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("a running move shows its progress, then what stayed behind", async ({
  page,
}) => {
  await setupAdmin(page);
  let moving: { done: number; total: number } | null = { done: 3, total: 12 };
  await page.route(api, (route) =>
    route.fulfill({
      json: { patterns: stored, moving, notMoved: moving ? 0 : 2 },
    }),
  );
  await openPage(page);

  await expect(page.getByText("Moving 3 of 12")).toBeVisible();
  await expect(radio(page, "Author / Title")).toBeDisabled();
  await expect(save(page)).toHaveCount(0);

  moving = null;
  await expect(
    page.getByText("2 files could not be moved. The server's log says why."),
  ).toBeVisible();
  await expect(page.getByText("Moving 3 of 12")).toHaveCount(0);
  await expect(radio(page, "Author / Title")).toBeEnabled();
  await expect(save(page)).toBeVisible();
});

test("what stayed behind is tried again without a change", async ({ page }) => {
  await setupAdmin(page);
  let notMoved = 2;
  const sent: unknown[] = [];
  await page.route(api, (route) => {
    if (route.request().method() === "PUT") {
      sent.push(route.request().postDataJSON());
      notMoved = 0;
    }
    return route.fulfill({
      json: { patterns: stored, moving: null, notMoved },
    });
  });
  await openPage(page);

  await expect(page.getByText("2 files could not be moved.")).toBeVisible();
  await expect(save(page)).toBeEnabled();
  await save(page).click();

  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  expect(sent).toEqual([stored]);
  await expect(save(page)).toBeDisabled();
});

test("a save during someone else's move keeps the draft", async ({ page }) => {
  await setupAdmin(page);
  // The other move only shows once the page has asked again.
  let moving: { done: number; total: number } | null = null;
  await page.route(api, (route) => {
    if (route.request().method() === "PUT") {
      moving = { done: 3, total: 12 };
      return route.fulfill({
        status: 409,
        json: { error: { code: "files_moving", message: "busy" } },
      });
    }
    return route.fulfill({
      json: { patterns: stored, moving, notMoved: 0 },
    });
  });
  await openPage(page);
  await radio(page, "No author folders").check();
  await save(page).click();

  await expect(page.getByRole("alert")).toHaveText(
    "Nothing was saved, because files were being moved. Save again once they are done.",
  );
  await expect(page.getByText("Moving 3 of 12")).toBeVisible();
  await expect(radio(page, "No author folders")).toBeChecked();
});

test("numbers for an older draft open no dialog", async ({ page }) => {
  await setupAdmin(page);
  const held: (() => void)[] = [];
  await page.route(`${api}/moves`, async (route) => {
    await new Promise<void>((resolve) => held.push(resolve));
    await route.fulfill({
      json: { ebooks: 1, audiobooks: 0, example: null },
    });
  });
  await openPage(page);
  await radio(page, "No author folders").check();
  await save(page).click();
  await expect(save(page)).toBeDisabled();
  await expect(save(page)).toHaveAttribute("aria-busy", "true");
  await expect.poll(() => held.length).toBe(1);
  // Marked as not available, which alone would not stop a press.
  await save(page).click({ force: true });
  await page.evaluate(() => new Promise((r) => setTimeout(r, 200)));
  expect(held).toHaveLength(1);

  await radio(page, "Author / Series / Title").check();
  await expect(save(page)).toBeEnabled();
  const answered = page.waitForResponse(`${api}/moves`);
  held[0]?.();
  await (await answered).finished();
  await page.evaluate(() => new Promise((r) => setTimeout(r, 200)));
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("the question stays while the save is under way", async ({ page }) => {
  await setupAdmin(page);
  await page.route(`${api}/moves`, (route) =>
    route.fulfill({ json: { ebooks: 1, audiobooks: 0, example: null } }),
  );
  await page.route(api, async (route) => {
    // Never answered: the save stays under way.
    if (route.request().method() !== "PUT") await route.continue();
  });
  await openPage(page);
  await radio(page, "No author folders").check();
  await save(page).click();

  const dialog = page.getByRole("dialog", { name: "Move 1 e-book?" });
  await dialog.getByRole("button", { name: "Save and move" }).click();
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Close" }).click();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
});

test("the page keeps the focus and takes no input while it saves", async ({
  page,
}) => {
  await setupAdmin(page);
  const answer = Promise.withResolvers<void>();
  await page.route(api, async (route) => {
    if (route.request().method() === "PUT") await answer.promise;
    await route.continue();
  });
  await openPage(page);
  await radio(page, "No author folders").check();
  await save(page).press("Enter");
  const other = radio(page, "Author / Title");
  await expect(other).toHaveAttribute("aria-disabled", "true");
  await expect(save(page)).toBeFocused();
  await other.press("Space");
  await expect(other).toBeFocused();
  await expect(other).not.toBeChecked();

  answer.resolve();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expect(radio(page, "No author folders")).toBeChecked();
});

test("Save dims at once when a pattern cannot be used, and stays reachable", async ({
  page,
}) => {
  await setupAdmin(page);
  await openPage(page);
  await radio(page, "No author folders").check();
  await expect(save(page)).toBeEnabled();
  await radio(page, "Own patterns").check();
  await field(page).fill("{autor}/{title}");
  // Read once: a dimming that comes a moment later would pass a second look.
  expect(
    await save(page).evaluate((button) => getComputedStyle(button).opacity),
  ).toBe("0.6");
  await expect(save(page)).toBeDisabled();
  await save(page).focus();
  await expect(save(page)).toBeFocused();
});
