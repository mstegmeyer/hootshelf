import { buildEpub } from "../../apps/server/src/test/epub.ts";
import { addFile, createBook } from "../catalogue.ts";
import { expect, setupAdmin, test } from "../fixtures.ts";

const paragraph = (label: string, repeat: number) =>
  Array.from(
    { length: repeat },
    (_, i) =>
      `<p>${label} paragraph ${i + 1}. The quick brown fox jumps over the lazy dog across many lines of prose so each chapter spans multiple pages in the reader.</p>`,
  ).join("");

function multiChapterEpub(title: string) {
  return {
    name: "book.epub",
    mimeType: "application/epub+zip",
    buffer: Buffer.from(
      buildEpub({
        title,
        authors: ["Jane Austen"],
        chapters: [
          {
            href: "text/ch1.xhtml",
            title: "Chapter 1: Arrivals",
            body: `<h1>Chapter 1: Arrivals</h1>${paragraph("First chapter", 16)}`,
          },
          {
            href: "text/ch2.xhtml",
            title: "Chapter 2: The Ferry",
            body: `<h1>Chapter 2: The Ferry</h1>${paragraph("Second chapter", 16)}`,
          },
          {
            href: "text/ch3.xhtml",
            title: "Chapter 3: Epilogue",
            body: `<h1>Chapter 3: Epilogue</h1>${paragraph("Third chapter", 16)}`,
          },
        ],
      }),
    ),
  };
}

test("reading an EPUB in the browser, turning pages with arrow keys, and reopening at the same place", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Northanger Abbey",
    authors: ["Jane Austen"],
    pageCount: 120,
    copy: {},
  });
  const updated = await addFile(
    page,
    book.id,
    multiChapterEpub("Northanger Abbey"),
  );
  const fileId = updated.files[0]?.id;
  expect(fileId).toBeTruthy();

  await page.goto(`/books/${book.id}`);
  await page.getByRole("button", { name: "Read" }).first().click();

  // First time opening asks whether you are reading this book.
  const question = page.getByRole("dialog", {
    name: "Are you reading this book?",
  });
  await expect(question).toBeVisible();
  await question.getByRole("button", { name: "Start reading" }).click();

  await expect(page).toHaveURL(new RegExp(`/read/${fileId}`));
  // Full-screen: no app navigation sidebar.
  await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Northanger Abbey" }),
  ).toBeVisible();

  const progress = page.getByTestId("reader-progress");
  await expect(progress).toHaveText("Page 1 of 120");

  // Turn pages with the arrow key and wait for the saved position to persist.
  const savePromise = page.waitForResponse(
    (res) =>
      res.url().includes(`/api/v1/reading/positions/${fileId}`) &&
      res.request().method() === "PUT" &&
      res.status() === 200,
  );
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await savePromise;

  const afterTurns = await progress.textContent();
  expect(afterTurns).toMatch(/^Page \d+ of 120$/);
  expect(afterTurns).not.toBe("Page 1 of 120");

  // Reload and confirm the reader opens at the same place.
  await page.reload();
  await expect(progress).toHaveText(afterTurns ?? "");

  // Back to book page, then check "Continue" on the Reading page.
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page).toHaveURL(new RegExp(`/books/${book.id}`));

  await page.goto("/reading");
  const continueBtn = page.getByRole("button", { name: "Continue" });
  await expect(continueBtn).toBeVisible();
  await continueBtn.click();
  await expect(page).toHaveURL(new RegExp(`/read/${fileId}`));
  await expect(progress).toHaveText(afterTurns ?? "");
});

test("opening a position saved through the API with a Readium locator", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Persuasion",
    authors: ["Jane Austen"],
    pageCount: 100,
    copy: {},
  });
  const updated = await addFile(page, book.id, multiChapterEpub("Persuasion"));
  const fileId = updated.files[0]?.id;
  expect(fileId).toBeTruthy();

  // Save a Readium locator pointing to Chapter 3 via the API (as the phone app does).
  const readiumLocator = JSON.stringify({
    href: "OEBPS/text/ch3.xhtml",
    type: "application/xhtml+xml",
    title: "Chapter 3: Epilogue",
    locations: {
      progression: 0,
      totalProgression: 0.67,
    },
  });
  const save = await page.request.put(`/api/v1/reading/positions/${fileId}`, {
    data: {
      locator: readiumLocator,
      fraction: 0.67,
      reachedAt: Date.now(),
    },
  });
  expect(save.status()).toBe(200);

  // Mark as reading so the reader opens directly without the start prompt.
  const status = await page.request.put(`/api/v1/reading/books/${book.id}`, {
    data: { status: "reading", date: "2026-12-20" },
  });
  expect(status.status()).toBe(200);

  await page.goto(`/read/${fileId}`);
  await expect(page.getByText("Chapter 3: Epilogue")).toBeVisible();
  const progress = page.getByTestId("reader-progress");
  await expect(progress).toHaveText(/^Page [6-9]\d of 100$/);

  // Contents dialog navigates to Chapter 1.
  await page.getByRole("button", { name: "Contents" }).click();
  const toc = page.getByRole("dialog", { name: "Contents" });
  await expect(toc).toBeVisible();
  await toc.getByRole("button", { name: /Chapter 1: Arrivals/ }).click();
  await expect(toc).toBeHidden();
  await expect(progress).toHaveText("Page 1 of 100");
});

test("DRM-protected EPUBs do not offer a Read button", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Locked Book",
    authors: ["Some Author"],
    copy: {},
  });
  await addFile(page, book.id, {
    name: "locked.epub",
    mimeType: "application/epub+zip",
    buffer: Buffer.from(buildEpub({ title: "Locked Book", encryption: "drm" })),
  });
  await page.goto(`/books/${book.id}`);
  await expect(page.getByRole("button", { name: "Read" })).toHaveCount(0);
});
