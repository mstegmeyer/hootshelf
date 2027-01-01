import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { buildEpub, buildPdf } from "../../apps/server/src/test/epub.ts";
import { addFile, audiobookFixtures, createBook } from "../catalogue.ts";
import { createMember, expect, setupAdmin, test } from "../fixtures.ts";
import { signIn } from "../reading.ts";

const epub = (title: string, name = "book.epub", author = "Umberto Eco") => ({
  name,
  mimeType: "application/epub+zip",
  buffer: Buffer.from(buildEpub({ title, authors: [author] })),
});

const window_ = (page: Page) =>
  page.getByRole("dialog", { name: "Find or add" });

async function openFind(page: Page) {
  await page.goto("/library");
  await page.getByRole("button", { name: "Find or add" }).first().click();
  return window_(page);
}

async function chooseFiles(
  page: Page,
  files: ReturnType<typeof epub>[] | string,
  command = "Upload files",
) {
  const chooser = page.waitForEvent("filechooser");
  await window_(page).getByRole("option", { name: command }).click();
  await (await chooser).setFiles(files);
}

async function upload(page: Page, ...files: ReturnType<typeof epub>[]) {
  await openFind(page);
  await chooseFiles(page, files);
  return window_(page);
}

/** A drag of files over the page, as the browser reports one. */
async function drop(page: Page, files: ReturnType<typeof epub>[]) {
  const data = await page.evaluateHandle(
    (files) => {
      const data = new DataTransfer();
      for (const { name, mimeType, base64 } of files) {
        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
        data.items.add(new File([bytes], name, { type: mimeType }));
      }
      return data;
    },
    files.map(({ buffer, ...file }) => ({
      ...file,
      base64: buffer.toString("base64"),
    })),
  );
  const target = page.locator("body");
  await target.dispatchEvent("dragover", { dataTransfer: data });
  await target.dispatchEvent("drop", { dataTransfer: data });
}

const shelved = async (page: Page, title: string) => {
  const book = await createBook(page, {
    title,
    authors: ["Umberto Eco"],
    copy: {},
  });
  return book;
};

const filesOf = async (page: Page, bookId: string) => {
  const response = await page.request.get(`/api/v1/books/${bookId}`);
  return (await response.json()).files as { size: number; createdAt: number }[];
};

test("an e-book dropped on the page makes a new book, and Undo takes it away", async ({
  page,
  ebookDir,
}) => {
  await setupAdmin(page);
  await page.goto("/library");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await drop(page, [epub("Baudolino")]);

  const card = window_(page);
  await expect(card.getByRole("heading", { name: "Baudolino" })).toBeVisible();
  await expect(card).toContainText("With the file book.epub");
  await card.getByRole("button", { name: "Add to your library" }).click();
  await expect(
    card.getByRole("heading", { name: /Baudolino.*in your library/ }),
  ).toBeVisible();
  const path = join(ebookDir, "Eco, Umberto/Baudolino.epub");
  expect(existsSync(path)).toBe(true);

  await card.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => existsSync(path)).toBe(false);
});

test("an e-book of a book on the shelf goes to that book, also by Undo back", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await shelved(page, "Baudolino");
  const card = await upload(page, epub("Baudolino"));

  await expect(card).toContainText("book.epub goes with Baudolino");
  await card.getByRole("button", { name: "Add to this book" }).click();
  await expect(
    card.getByRole("heading", { name: /Baudolino.*in your library/ }),
  ).toBeVisible();
  expect(await filesOf(page, book.id)).toHaveLength(1);

  await card.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => filesOf(page, book.id)).toHaveLength(0);
});

test("a file the book has already is replaced only after a yes", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await shelved(page, "Baudolino");
  await addFile(page, book.id, epub("Baudolino"));
  const [before] = await filesOf(page, book.id);
  const revised = epub("Baudolino", "revised.epub");
  revised.buffer = Buffer.from(
    buildEpub({
      title: "Baudolino",
      authors: ["Umberto Eco"],
      language: "it",
    }),
  );

  let card = await upload(page, revised);
  await card.getByRole("button", { name: "Add to this book" }).click();
  await card.getByRole("button", { name: "Keep the old one" }).click();
  await expect(card.getByRole("combobox")).toBeVisible();
  expect(await filesOf(page, book.id)).toEqual([before]);

  await card.getByRole("button", { name: "Close" }).click();
  card = await upload(page, revised);
  await card.getByRole("button", { name: "Add to this book" }).click();
  await card.getByRole("button", { name: "Replace" }).click();
  await expect(
    card.getByRole("heading", { name: /Baudolino.*in your library/ }),
  ).toBeVisible();
  const [after] = await filesOf(page, book.id);
  expect(after).not.toEqual(before);
  // Nothing to take back: the old file is gone.
  await expect(card.getByRole("button", { name: "Undo" })).toHaveCount(0);
});

test("a file that says nothing goes with the book chosen in the field", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await shelved(page, "Baudolino");
  const card = await upload(page, {
    name: "scan.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(buildPdf()),
  });

  await expect(card).toContainText("scan.pdf goes with the book you choose");
  await card.getByRole("combobox").fill("Baudo");
  await card.getByRole("option", { name: /Baudolino/ }).click();
  await expect(
    card.getByRole("heading", { name: /Baudolino.*in your library/ }),
  ).toBeVisible();
  expect(await filesOf(page, book.id)).toHaveLength(1);
});

test("several e-books follow one another, and closing keeps the rest", async ({
  page,
}) => {
  await setupAdmin(page);
  const card = await upload(
    page,
    epub("Baudolino", "a.epub"),
    epub("Foucault's Pendulum", "b.epub"),
    epub("The Island of the Day Before", "c.epub"),
  );

  await card.getByRole("button", { name: "Add to your library" }).click();
  await card.getByRole("button", { name: "Next: b.epub, 1 more" }).click();
  await expect(
    card.getByRole("heading", { name: "Foucault's Pendulum" }),
  ).toBeVisible();
  await card.getByRole("button", { name: "Close" }).click();
  await expect(card).toBeHidden();

  // The pill opens the card again.
  await page.getByRole("button", { name: /Which book is it\?/ }).click();
  await expect(window_(page)).toContainText("With the file");
});

test("a folder of audio files is one audiobook", async ({ page }) => {
  await setupAdmin(page);
  await openFind(page);
  await chooseFiles(page, audiobookFixtures, "Upload a folder");

  const card = window_(page);
  await card.getByRole("button", { name: "Add to your library" }).click();
  await expect(
    card.getByRole("heading", { name: /in your library/ }),
  ).toBeVisible();
});

test("what is no e-book and no audio is named and left out", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/library");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await drop(page, [
    { name: "cover.psd", mimeType: "image/psd", buffer: Buffer.from("x") },
  ]);

  await expect(
    page.getByText(
      "Only e-books and audio files can be added. cover.psd was left out.",
    ),
  ).toBeVisible();
  await expect(window_(page)).toBeHidden();
});

test("a member is offered no upload, and a drop does not leave the page", async ({
  page,
}) => {
  await setupAdmin(page);
  const member = await createMember(page);
  await signIn(page.request, member);
  const card = await openFind(page);
  await expect(
    card.getByRole("option", { name: "Enter a book by hand" }),
  ).toBeVisible();
  await expect(card.getByRole("option", { name: /Upload/ })).toHaveCount(0);
  await card.getByRole("button", { name: "Close" }).click();

  await drop(page, [epub("Baudolino")]);
  await expect(page).toHaveURL(/\/library$/);
  await expect(card).toBeHidden();
});
