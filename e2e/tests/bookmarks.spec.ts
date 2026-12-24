import type { Page } from "@playwright/test";
import { buildEpub } from "../../apps/server/src/test/epub.ts";
import { addFile, createBook, importAudiobook } from "../catalogue.ts";
import {
  createMember,
  expect,
  openAccountMenu,
  setupAdmin,
  test,
} from "../fixtures.ts";
import { dismissToast } from "../toast.ts";

const chapter = (number: number, title: string) => ({
  href: `text/ch${number}.xhtml`,
  title,
  body: `<h1>${title}</h1>${Array.from(
    { length: 16 },
    (_, i) =>
      `<p>${title}, paragraph ${i + 1}. The quick brown fox jumps over the lazy dog across many lines of prose so each chapter spans several pages.</p>`,
  ).join("")}`,
});

const epub = {
  name: "book.epub",
  mimeType: "application/epub+zip",
  buffer: Buffer.from(
    buildEpub({
      title: "Emma",
      chapters: [chapter(1, "Arrivals"), chapter(2, "The Ferry")],
    }),
  ),
};

const progress = (page: Page) => page.getByTestId("reader-progress");

test("bookmarking a page in the browser and finding it again", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Emma",
    pageCount: 120,
    copy: {},
  });
  const added = await addFile(page, book.id, epub);
  await page.goto(`/read/${added.files[0]?.id}`);
  await page.getByRole("button", { name: "Just looking" }).click();
  await expect(progress(page)).toHaveText("Page 1 of 120");

  await page.getByRole("button", { name: "Next page" }).click();
  await expect(progress(page)).not.toHaveText("Page 1 of 120");
  const marked = (await progress(page).textContent()) ?? "";

  await page.getByRole("button", { name: "Bookmark this page" }).click();
  const remove = page.getByRole("button", { name: "Remove bookmark" });
  await expect(remove).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Add note" }).click();
  // Typed, not filled: the field has to hold the cursor by itself.
  const note = page.getByLabel("Your note");
  await expect(note).toBeFocused();
  await page.keyboard.type("Look this up");
  await page.getByRole("button", { name: "Save" }).click();

  // It stays after a reload, and only on its page.
  await page.reload();
  await expect(progress(page)).toHaveText(marked);
  await expect(remove).toBeVisible();
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(
    page.getByRole("button", { name: "Bookmark this page" }),
  ).toBeVisible();

  // From another chapter back to it.
  // The reader ignores a jump while it is still turning the page.
  await expect(async () => {
    await page.getByRole("button", { name: "Contents" }).click();
    await page.getByRole("button", { name: /Arrivals/ }).click();
    await expect(progress(page)).toHaveText("Page 1 of 120", { timeout: 1000 });
  }).toPass();
  await expect(
    page.getByRole("button", { name: /^Back to page/ }),
  ).toBeVisible();
  const later = (await progress(page).textContent()) ?? "";
  await page.getByRole("button", { name: "Contents" }).click();
  const dialog = page.getByRole("dialog", { name: "Contents" });
  await dialog.getByRole("button", { name: "Saved" }).click();
  await dialog.getByRole("button", { name: /Look this up/ }).click();
  await expect(progress(page)).toHaveText(marked);
  await expect(remove).toBeVisible();

  await remove.click();
  await expect(
    page.getByRole("button", { name: "Bookmark this page" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(remove).toBeVisible();

  // The book's page counts it and leads there.
  await page.goto(`/books/${book.id}`);
  await expect(page.getByText("1 bookmark", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Show" }).click();
  const yours = page.getByRole("dialog", { name: "Your bookmarks" });
  await yours.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Edit note" }).click();
  await expect(note).toBeFocused();
  await page.keyboard.press("Escape");
  await yours.getByRole("button", { name: /Look this up/ }).click();
  await expect(progress(page)).toHaveText(marked);
  expect(later).not.toBe(marked);
});

/** Selects words of the shown chapter, as a drag across them would. */
const select = (page: Page, words: string) =>
  page.evaluate((words) => {
    const view = document.querySelector("foliate-view") as unknown as {
      renderer: { getContents(): { doc: Document }[] };
    };
    const [content] = view.renderer.getContents();
    const paragraph = content?.doc.querySelector("p")?.firstChild;
    const from = paragraph?.textContent?.indexOf(words) ?? -1;
    if (!content || !paragraph || from < 0) throw new Error("not shown");
    const range = content.doc.createRange();
    range.setStart(paragraph, from);
    range.setEnd(paragraph, from + words.length);
    content.doc.getSelection()?.removeAllRanges();
    content.doc.getSelection()?.addRange(range);
  }, words);

test("highlighting a passage and sharing it with the household", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Emma",
    pageCount: 120,
    copy: {},
  });
  const added = await addFile(page, book.id, epub);
  const member = await createMember(page);
  await page.goto(`/read/${added.files[0]?.id}`);
  await page.getByRole("button", { name: "Just looking" }).click();
  await expect(progress(page)).toHaveText("Page 1 of 120");

  const popover = page.getByRole("dialog", { name: "Highlight" });
  await expect(async () => {
    await select(page, "quick brown fox");
    await expect(popover).toBeVisible({ timeout: 2000 });
  }).toPass();
  await popover.getByRole("button", { name: "Add note" }).click();
  await expect(page.getByLabel("Your note")).toBeFocused();
  await page.keyboard.type("Poor dog");
  await page.getByRole("button", { name: "Save" }).click();
  // A highlight is no bookmark of its page.
  await expect(
    page.getByRole("button", { name: "Bookmark this page" }),
  ).toBeVisible();

  // A colour chosen for words inside the highlight is the highlight's.
  await expect(async () => {
    await select(page, "brown");
    await popover
      .getByRole("button", { name: "Blue" })
      .click({ timeout: 2000 });
  }).toPass();

  await page.getByRole("button", { name: "Contents" }).click();
  const contents = page.getByRole("dialog", { name: "Contents" });
  await contents.getByRole("button", { name: "Saved" }).click();
  await contents.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Share with household" }).click();
  const meta = contents.getByText(/^Blue.*Shared with household$/);
  await expect(meta).toBeVisible();
  // Wraps where it does not fit, never cut off.
  expect(
    await meta.evaluate((line) => line.scrollWidth <= line.clientWidth),
  ).toBe(true);

  await page.goto(`/books/${book.id}`);
  await expect(page.getByText("You: 1 highlight")).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /Export as text/ }).click();
  expect((await download).suggestedFilename()).toBe("Emma – highlights.md");

  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await page.getByLabel("Email").fill(member.email);
  await page.getByLabel("Password").fill(member.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/library$/);
  await page.goto(`/books/${book.id}`);
  const shared = page.getByRole("region", { name: "Shared highlights" });
  await expect(shared.getByText(/: 1 highlight$/)).toBeVisible();
  await expect(page.getByText("Poor dog")).toBeHidden();
  await shared.getByRole("button", { name: "Show" }).click();
  await expect(page.getByRole("dialog")).toContainText("quick brown fox");
  await expect(page.getByRole("dialog")).toContainText("Poor dog");
});

test("bookmarking a moment of an audiobook and jumping to it", async ({
  page,
  audiobookDir,
}) => {
  await setupAdmin(page);
  const title = "Two Files";
  const book = await importAudiobook(page, audiobookDir, title, [
    "01 one.mp3",
    "02 two.mp3",
  ]);
  await page.goto(`/books/${book.id}`);
  await page
    .getByRole("region", { name: "Audiobook" })
    .getByRole("button", { name: "Listen", exact: true })
    .click();
  await page.getByRole("button", { name: "Just looking" }).click();
  const bar = page.getByRole("region", { name: "Audiobook player" });
  await expect(bar).toBeVisible();
  const desktop = test.info().project.name === "desktop";
  if (!desktop) {
    await bar.getByRole("button", { name: "Show the player controls" }).click();
  }
  const controls = desktop ? bar : page.getByRole("dialog", { name: title });

  await controls.getByRole("button", { name: "Bookmark this moment" }).click();
  await expect(
    controls.getByRole("button", { name: "Remove bookmark" }),
  ).toBeVisible();
  await expect(controls.getByTestId("bookmark-tick")).toHaveCount(1);
  await dismissToast(page);

  await controls.getByRole("button", { name: "Chapters" }).click();
  const list = page.getByRole("dialog", { name: "Chapters" });
  await list.getByRole("button", { name: "Bookmarks" }).click();
  await list.getByRole("button", { name: /^0:00:/ }).click();
  await controls
    .getByRole("button", { name: "Back to where you were" })
    .click();
  await expect(
    controls.getByRole("button", { name: "Back to where you were" }),
  ).toBeHidden();
});
