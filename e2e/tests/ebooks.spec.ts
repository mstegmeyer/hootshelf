import { existsSync } from "node:fs";
import { mkdir, readFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { buildEpub, buildPdf } from "../../apps/server/src/test/epub.ts";
import { addFile, createBook, createCopy } from "../catalogue.ts";
import {
  addToBook,
  bookContents,
  contentsRow,
  editDetails,
  expect,
  rowAction,
  setupAdmin,
  test,
} from "../fixtures.ts";
import { dismissToast, toasts } from "../toast.ts";

// EPUBs and PDFs are built in code; the metadata stub knows 9780140328721
// as "Fantastic Mr. Fox".

const epub = (options: Parameters<typeof buildEpub>[0]) => ({
  name: "book.epub",
  mimeType: "application/epub+zip",
  buffer: Buffer.from(buildEpub(options)),
});
const pdf = (text?: string) => ({
  name: "book.pdf",
  mimeType: "application/pdf",
  buffer: Buffer.from(buildPdf(text)),
});

async function uploadInDialog(page: Page, file: ReturnType<typeof epub>) {
  await page.goto("/library?add=true");
  const dialog = page.getByRole("dialog", { name: "Add a book" });
  await dialog.getByRole("tab", { name: "Upload a file" }).click();
  await dialog.getByLabel("EPUB or PDF file").setInputFiles(file);
  return dialog;
}

test("uploading an EPUB through the add dialog", async ({ page, ebookDir }) => {
  await setupAdmin(page);
  const dialog = await uploadInDialog(
    page,
    epub({ title: "The Name of the Rose", authors: ["Umberto Eco"] }),
  );
  await expect(dialog).toContainText("The Name of the Rose");
  await expect(dialog).toContainText("Umberto Eco");
  await expect(dialog).toContainText("Found on the EPUB file");
  await expect(dialog).toContainText("With the file book.epub");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog).toBeHidden();

  const book = page.getByRole("link", { name: /The Name of the Rose/ });
  await expect(book).toBeVisible();
  await expect(book.getByRole("img", { name: "E-book" })).toBeVisible();
  expect(
    existsSync(join(ebookDir, "Eco, Umberto/The Name of the Rose.epub")),
  ).toBe(true);
});

test("adding the next file stays on the upload tab, and a bad file shows no old success", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/library?add=true");
  const dialog = page.getByRole("dialog", { name: "Add a book" });
  const uploadTab = dialog.getByRole("tab", { name: "Upload a file" });
  await uploadTab.click();
  const input = dialog.getByLabel("EPUB or PDF file");

  await input.setInputFiles(
    epub({ title: "The Name of the Rose", authors: ["Umberto Eco"] }),
  );
  await expect(dialog).toContainText("The Name of the Rose");
  await dialog.getByRole("button", { name: "Add and enter next" }).click();
  await expect(dialog.getByRole("status")).toHaveText(
    "“The Name of the Rose” was added.",
  );
  await expect(uploadTab).toHaveAttribute("aria-selected", "true");

  await input.setInputFiles({
    name: "broken.epub",
    mimeType: "application/epub+zip",
    buffer: Buffer.from("not an e-book at all"),
  });
  await expect(
    dialog.getByText("This file could not be read. It may be damaged."),
  ).toBeVisible();
  await expect(dialog.getByRole("status")).toBeHidden();

  await input.setInputFiles(
    epub({ title: "Baudolino", authors: ["Umberto Eco"] }),
  );
  await expect(dialog).toContainText("Baudolino");
  await dialog.getByRole("button", { name: "Add and enter next" }).click();
  await expect(dialog.getByRole("status")).toHaveText("“Baudolino” was added.");
  await expect(uploadTab).toHaveAttribute("aria-selected", "true");
});

test("a damaged e-book says it could not be read", async ({ page }) => {
  await setupAdmin(page);
  const dialog = await uploadInDialog(page, {
    name: "broken.epub",
    mimeType: "application/epub+zip",
    buffer: Buffer.from("not an e-book at all"),
  });
  await expect(
    dialog.getByText("This file could not be read. It may be damaged."),
  ).toBeVisible();
  await expect(dialog.getByText(/Only EPUB and PDF/)).toBeHidden();
});

test("the book page shows the file and downloads it", async ({ page }) => {
  await setupAdmin(page);
  const created = await createBook(page, {
    title: "Dune",
    authors: ["Frank Herbert"],
    copy: {},
  });
  const file = epub({ title: "Dune" });
  await addFile(page, created.id, file);
  await page.goto(`/books/${created.id}`);

  const section = contentsRow(page, "E-book · EPUB");
  await expect(section).toBeVisible();
  const name = section.getByText("Dune.epub", { exact: true });
  await expect(name).toBeVisible();
  await expect(name).toHaveAttribute("title", "Herbert, Frank/Dune.epub");
  const downloading = page.waitForEvent("download");
  await section.getByRole("link", { name: "Download" }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe("Dune.epub");
  const saved = await readFile(await download.path());
  expect(saved.subarray(0, 2).toString()).toBe("PK");
});

test("an e-book-only book is read from the header and downloaded from its row", async ({
  page,
}) => {
  await setupAdmin(page);
  const dialog = await uploadInDialog(
    page,
    epub({ title: "Middlemarch", authors: ["George Eliot"] }),
  );
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog).toBeHidden();
  await dismissToast(page);
  await page.getByRole("link", { name: /Middlemarch/ }).click();

  // The first "Read" is the header's, ahead of the reading status.
  await expect(
    page.getByRole("button", { name: "Read", exact: true }).first(),
  ).toBeInViewport();
  const download = contentsRow(page, "E-book · EPUB").getByRole("link", {
    name: "Download",
  });
  await expect(download).toHaveAttribute("download");
  await expect(
    page.getByText("There is no copy of this book in the household."),
  ).toHaveCount(0);
  await expect(bookContents(page).getByRole("listitem")).toHaveCount(1);

  await addToBook(page, "Add a copy");
  const add = page.getByRole("dialog", { name: "Add a copy" });
  await add.getByRole("button", { name: "Add copy" }).click();
  await expect(add).toBeHidden();
  await expect(bookContents(page).getByRole("listitem")).toHaveCount(2);
});

test("renaming a book moves its file", async ({ page, ebookDir }) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Name of the Rose",
    authors: ["Umberto Eco"],
    copy: {},
  });
  await addFile(page, book.id, pdf());
  await page.goto(`/books/${book.id}`);
  const section = contentsRow(page, "E-book · PDF");
  await expect(
    section.getByTitle("Eco, Umberto/Name of the Rose.pdf"),
  ).toBeVisible();

  await editDetails(page);
  const dialog = page.getByRole("dialog", { name: "Edit details" });
  await dialog.getByLabel("Title", { exact: true }).fill("Der Name der Rose");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  await expect(
    section.getByTitle("Eco, Umberto/Der Name der Rose.pdf"),
  ).toBeVisible();
  expect(existsSync(join(ebookDir, "Eco, Umberto/Der Name der Rose.pdf"))).toBe(
    true,
  );
  expect(existsSync(join(ebookDir, "Eco, Umberto/Name of the Rose.pdf"))).toBe(
    false,
  );
});

test("attaching a PDF to a book on its page", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Middlemarch",
    authors: ["George Eliot"],
    copy: {},
  });
  await page.goto(`/books/${book.id}`);
  const section = contentsRow(page, "E-book · PDF");
  await expect(section).toHaveCount(0);

  const choosing = page.waitForEvent("filechooser");
  await addToBook(page, "Add e-book");
  await (await choosing).setFiles(pdf());
  await expect(
    section.getByTitle("Eliot, George/Middlemarch.pdf"),
  ).toBeVisible();
  await expect(toasts(page)).toContainText("Added the PDF file");
  await dismissToast(page);

  // Another PDF asks before it replaces the first.
  const again = page.waitForEvent("filechooser");
  await rowAction(page, section, "Upload a new version");
  await (await again).setFiles(pdf("second"));
  const replace = page.getByRole("dialog", {
    name: "Replace the PDF file of Middlemarch?",
  });
  await replace.getByRole("button", { name: "Replace" }).click();
  await expect(replace).toBeHidden();
  await expect(section).toHaveCount(1);
  await expect(toasts(page)).toContainText("Replaced the PDF file");
});

/** Holds the pieces of uploads back until it is released. */
async function holdPieces(page: Page) {
  const arrive = Promise.withResolvers<void>();
  await page.route(/\/uploads\/[^/]+\/files/, async (route) => {
    await arrive.promise;
    await route.continue();
  });
  return () => arrive.resolve();
}

async function chooseEbook(page: Page, file: ReturnType<typeof epub>) {
  const choosing = page.waitForEvent("filechooser");
  await addToBook(page, "Add e-book");
  await (await choosing).setFiles(file);
}

test("an upload goes on while other pages are open", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  const release = await holdPieces(page);
  await page.goto(`/books/${book.id}`);
  await chooseEbook(page, pdf());
  const row = bookContents(page).getByRole("progressbar", { name: "book.pdf" });
  await expect(row).toBeVisible();

  await page.getByRole("link", { name: "Library" }).first().click();
  await expect(page).toHaveURL(/\/library/);
  await expect(page.getByRole("button", { name: /^Uploading/ })).toBeVisible();
  await page.goBack();
  await expect(row).toBeVisible();

  release();
  await expect(contentsRow(page, "E-book · PDF")).toBeVisible();
  await expect(row).toBeHidden();
  await expect(
    page.getByRole("button", { name: /^Dune has its e-book/ }),
  ).toBeVisible();
});

test("a cancelled upload goes, and can be started again", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  const release = await holdPieces(page);
  await page.goto(`/books/${book.id}`);
  await chooseEbook(page, pdf());
  const row = bookContents(page).getByRole("progressbar");
  // By keyboard: WebKit gives a clicked button no focus to pass on.
  await bookContents(page)
    .getByRole("button", { name: "Cancel" })
    .press("Enter");
  await expect(row).toBeHidden();
  await expect(
    bookContents(page).getByRole("button", { name: "Add", exact: true }),
  ).toBeFocused();
  await expect(toasts(page)).toContainText("Upload cancelled");

  await toasts(page).getByRole("button", { name: "Upload again" }).click();
  await expect(row).toBeVisible();
  release();
  await expect(contentsRow(page, "E-book · PDF")).toBeVisible();
});

test("a book that got such a file meanwhile asks before it is replaced", async ({
  page,
  ebookDir,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  const release = await holdPieces(page);
  await page.goto(`/books/${book.id}`);
  await chooseEbook(page, pdf("mine"));
  await expect(bookContents(page).getByRole("progressbar")).toBeVisible();
  const { files } = await addFile(page, book.id, pdf("theirs"));
  release();

  await expect(
    bookContents(page).getByText("Dune has a PDF file by now."),
  ).toBeVisible();
  const stored = () => readFile(join(ebookDir, files[0]?.path ?? ""), "latin1");
  expect(await stored()).toContain("theirs");
  await expect(
    page.getByRole("button", {
      name: /^Upload stopped.*Dune has a PDF file by now/,
    }),
  ).toBeVisible();
  await expect(bookContents(page).getByRole("alert")).toHaveCount(0);
  await bookContents(page)
    .getByRole("button", { name: "Replace" })
    .press("Enter");
  await expect(toasts(page)).toContainText("Replaced the PDF file");
  await expect(bookContents(page).getByRole("progressbar")).toBeHidden();
  await expect(
    bookContents(page).getByRole("button", { name: "Add", exact: true }),
  ).toBeFocused();
  expect(await stored()).toContain("mine");
});

/** Refuses the first piece of an upload, as the server would. */
async function refusePiece(page: Page, status: number, code: string) {
  await page.route(
    /\/uploads\/[^/]+\/files/,
    (route) =>
      route.fulfill({ status, json: { error: { code, message: code } } }),
    { times: 1 },
  );
}

test("the focus stays in the row of an upload that is tried again", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  const release = await holdPieces(page);
  await refusePiece(page, 503, "storage_unavailable");
  await page.goto(`/books/${book.id}`);
  await chooseEbook(page, pdf());
  await bookContents(page)
    .getByRole("button", { name: "Try again" })
    .press("Enter");
  await expect(
    bookContents(page).getByRole("button", { name: "Cancel" }),
  ).toBeFocused();
  release();
  await expect(contentsRow(page, "E-book · PDF")).toBeVisible();
  await expect(
    bookContents(page).getByRole("button", { name: "Add", exact: true }),
  ).toBeFocused();
});

test("a file another book has leads to it, and is only put away", async ({
  page,
}) => {
  await setupAdmin(page);
  const other = await createBook(page, { title: "Emma", copy: {} });
  await addFile(page, other.id, pdf("same"));
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  await chooseEbook(page, pdf("same"));

  const contents = bookContents(page);
  await expect(
    contents.getByRole("link", { name: "Open that book" }),
  ).toHaveAttribute("href", `/books/${other.id}`);
  await expect(contents.getByRole("button", { name: "Try again" })).toHaveCount(
    0,
  );
  await contents.getByRole("button", { name: "Dismiss" }).click();
  await expect(contents.getByText("already in the library")).toBeHidden();
  await expect(toasts(page).getByText("Upload cancelled")).toHaveCount(0);
});

test("an upload of an ended session leads to signing in", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await refusePiece(page, 401, "unauthorized");
  await page.goto(`/books/${book.id}`);
  await chooseEbook(page, pdf());
  await expect(page).toHaveURL(/\/login/);
});

test("an EPUB with the ISBN of a wishlist book moves it into the library", async ({
  page,
}) => {
  await setupAdmin(page);
  const res = await page.request.post("/api/v1/books", {
    data: {
      title: "Fantastic Mr. Fox",
      authors: ["Roald Dahl"],
      isbns: ["9780140328721"],
      wantToRead: true,
    },
  });
  expect(res.status()).toBe(201);
  await page.goto("/library");
  await expect(page.getByText("Your library is empty.")).toBeVisible();

  const dialog = await uploadInDialog(
    page,
    epub({ title: "Fantastic Mr Fox", isbn: "9780140328721" }),
  );
  await expect(dialog).toContainText("Roald Dahl");
  await expect(
    dialog.getByRole("region", { name: "This book is already known" }),
  ).toContainText("Fantastic Mr. Fox");
  await dialog.getByRole("button", { name: "Add to this book" }).click();
  await expect(dialog).toBeHidden();

  const book = page.getByRole("link", { name: /Fantastic Mr\. Fox/ });
  await expect(book).toBeVisible();
  await expect(book.getByRole("img", { name: "E-book" })).toBeVisible();
});

test("removing a file", async ({ page, ebookDir }) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  const { files } = await addFile(page, book.id, pdf());
  await page.goto(`/books/${book.id}`);

  const section = contentsRow(page, "E-book · PDF");
  await rowAction(page, section, "Remove this file");
  const dialog = page.getByRole("dialog", { name: "Delete this file?" });
  await dialog.getByRole("button", { name: "Delete file" }).click();
  await expect(dialog).toBeHidden();
  await expect(section).toHaveCount(0);
  expect(existsSync(join(ebookDir, files[0]?.path ?? ""))).toBe(false);
});

test("the entry of a missing file goes without a question, and comes back with Undo", async ({
  page,
  ebookDir,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  const { files } = await addFile(page, book.id, pdf());
  await rm(join(ebookDir, files[0]?.path ?? ""));
  await page.goto(`/books/${book.id}`);

  const file = contentsRow(page, "E-book · PDF");
  const removed = contentsRow(page, "Missing file removed");
  await expect(file).toContainText("Missing from the library folder");
  await rowAction(page, file, "Remove from catalogue");
  await expect(removed).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await removed.getByRole("button").click();
  await expect(file).toBeVisible();

  await rowAction(page, file, "Remove from catalogue");
  await page.clock.fastForward(10_000);
  await expect(bookContents(page).getByRole("listitem")).toHaveCount(1);
  await expect(contentsRow(page, "Copy")).toBeVisible();
});

test("a missing file that is back before its entry is gone stays", async ({
  page,
  ebookDir,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  const { files } = await addFile(page, book.id, pdf());
  const path = join(ebookDir, files[0]?.path ?? "");
  const away = join(ebookDir, "away.pdf");
  await rename(path, away);
  await page.goto(`/books/${book.id}`);
  const file = contentsRow(page, "E-book · PDF");
  await rowAction(page, file, "Remove from catalogue");
  await expect(contentsRow(page, "Missing file removed")).toBeVisible();
  await rename(away, path);
  await page.clock.fastForward(10_000);
  await expect(toasts(page)).toContainText(
    "The file of “Dune” is in the library folder again, so it stays.",
  );
  await expect(file.getByRole("link", { name: "Download" })).toBeVisible();
  await expect(file).not.toContainText("Missing");
  expect(existsSync(path)).toBe(true);
});

test("the entry of a missing file stays while the e-book folder is away", async ({
  page,
  ebookDir,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await addFile(page, book.id, pdf());
  const other = await createBook(page, { title: "Emma", copy: {} });
  await addFile(page, other.id, pdf("Another"));
  await rename(ebookDir, `${ebookDir}.away`);
  await mkdir(ebookDir);
  await page.goto(`/books/${book.id}`);
  const file = contentsRow(page, "E-book · PDF");
  await rowAction(page, file, "Remove from catalogue");
  await expect(contentsRow(page, "Missing file removed")).toBeVisible();
  await page.clock.fastForward(10_000);
  await expect(toasts(page)).toContainText(
    "The folder with your e-books cannot be reached right now, so nothing was removed.",
  );
  await expect(file).toContainText("Missing from the library folder");

  await rm(ebookDir, { recursive: true });
  await rename(`${ebookDir}.away`, ebookDir);
  await page.reload();
  await expect(file.getByRole("link", { name: "Download" })).toBeVisible();
});

test("a missing file that was replaced before its entry is gone stays", async ({
  page,
  ebookDir,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  const { files } = await addFile(page, book.id, pdf());
  await rm(join(ebookDir, files[0]?.path ?? ""));
  await page.goto(`/books/${book.id}`);
  const file = contentsRow(page, "E-book · PDF");
  await rowAction(page, file, "Remove from catalogue");
  await expect(contentsRow(page, "Missing file removed")).toBeVisible();
  await addFile(page, book.id, pdf("Another"));
  await page.clock.fastForward(10_000);
  await expect(toasts(page)).toContainText(
    "The file of “Dune” is in the library folder again, so it stays.",
  );
  await expect(file).toBeVisible();
});

test("removing the last file says that the book stays when a copy was added since", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await addFile(page, book.id, pdf());
  const copy = await page.request.delete(
    `/api/v1/books/${book.id}/copies/${book.copies[0]?.id}`,
  );
  expect(copy.status()).toBe(200);
  await page.goto(`/books/${book.id}`);

  await rowAction(page, contentsRow(page, "E-book · PDF"), "Remove this file");
  const dialog = page.getByRole("dialog", { name: "Delete this file?" });
  await expect(dialog).toContainText("the book leaves the library");
  await createCopy(page, book.id);
  await dialog.getByRole("button", { name: "Delete file" }).click();
  await expect(toasts(page)).toContainText(
    "“Dune” stays in the library because it was modified in the meantime.",
  );
  await expect(contentsRow(page, "Copy")).toBeVisible();
});

test("a file replaced while the delete dialog is open stays", async ({
  page,
  ebookDir,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await addFile(page, book.id, pdf("first"));
  await page.goto(`/books/${book.id}`);

  await rowAction(page, contentsRow(page, "E-book · PDF"), "Remove this file");
  const dialog = page.getByRole("dialog", { name: "Delete this file?" });
  await expect(dialog).toBeVisible();
  const { files } = await addFile(page, book.id, pdf("second"));
  // Coming back to the tab loads the book again, now with the new file.
  const loaded = page.waitForResponse(`**/api/v1/books/${book.id}`);
  await page.evaluate(() =>
    window.dispatchEvent(new Event("visibilitychange")),
  );
  await loaded;
  await dialog.getByRole("button", { name: "Delete file" }).click();
  await expect(toasts(page)).toContainText(
    "The file stays because it was replaced in the meantime.",
  );
  await expect(dialog).toBeHidden();
  const stored = await readFile(join(ebookDir, files[0]?.path ?? ""), "latin1");
  expect(stored).toContain("second");
});

test("the delete dialog says what it deletes and starts on Cancel", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await addFile(page, book.id, pdf());
  await page.goto(`/books/${book.id}`);

  await rowAction(page, contentsRow(page, "E-book · PDF"), "Remove this file");
  const dialog = page.getByRole("dialog", { name: "Delete this file?" });
  await expect(dialog).toHaveAccessibleDescription(
    "The file is deleted from the library folder.",
  );
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
});

test("the e-book section in German", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("language", "de"));
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Momo",
    authors: ["Michael Ende"],
    copy: {},
  });
  await addFile(page, book.id, epub({ title: "Momo", encryption: "drm" }));
  await page.goto(`/books/${book.id}`);

  const section = page
    .getByRole("region", { name: "Exemplare und Dateien" })
    .getByRole("listitem")
    .filter({ hasText: "E-Book · EPUB" });
  await expect(section.getByTitle("Ende, Michael/Momo.epub")).toBeVisible();
  await expect(section.getByText(/^Kopiergeschützt/)).toBeVisible();
  await expect(
    section.getByRole("link", { name: "Herunterladen" }),
  ).toBeVisible();
  await page.goto("/library");
  await expect(page.getByText("1 Buch")).toBeVisible();
});
