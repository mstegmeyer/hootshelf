import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Locator, Page } from "@playwright/test";
import { copyWithToneTags } from "../../apps/server/src/test/audio.ts";
import { buildEpub } from "../../apps/server/src/test/epub.ts";
import {
  addFile,
  audiobookFixtures,
  createBook,
  fixtureSize,
  importAudiobook,
  placeInImport,
  startAudiobookUpload,
} from "../catalogue.ts";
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
import { closeFilters, openFilters } from "../pick.ts";
import { dismissToast, toasts } from "../toast.ts";

const twoFiles = ["01 one.mp3", "02 two.mp3"];

test("an audiobook shows on its book's page", async ({
  page,
  audiobookDir,
}) => {
  await setupAdmin(page);
  const book = await importAudiobook(page, audiobookDir, "Two Files", twoFiles);
  await page.goto(`/books/${book.id}`);

  // The header leads with listening, above the fold at every width.
  await expect(
    page.getByRole("button", { name: "Listen", exact: true }).first(),
  ).toBeInViewport();
  const section = contentsRow(page, "Audiobook");
  await expect(section.getByText("2 files")).toBeVisible();
  const { files } = await page.request
    .get(`/api/v1/books/${book.id}`)
    .then((res) => res.json() as Promise<{ files: { path: string }[] }>);
  const path = files[0]?.path ?? "";
  await expect(section.getByTitle(path, { exact: true })).toHaveText(
    path.split("/").at(-1) ?? "",
  );
  await expect(section.getByText(/\d+ min/)).toBeVisible();
  await expect(section.getByText(/\d+(\.\d+)? kB/)).toBeVisible();
  await expect(
    page.getByRole("img", { name: /\d+ min to listen to/ }).first(),
  ).toBeVisible();
  // What the book does not have is behind "Add".
  await expect(bookContents(page).getByRole("listitem")).toHaveCount(1);
  await bookContents(page)
    .getByRole("button", { name: "Add", exact: true })
    .click();
  await expect(page.getByRole("menuitem")).toHaveText([
    "Add a copy",
    "Add e-book",
  ]);
});

test("removing the audiobook", async ({ page, audiobookDir }) => {
  await setupAdmin(page);
  const created = await createBook(page, { title: "Two Files", copy: {} });
  const book = await importAudiobook(
    page,
    audiobookDir,
    "Two Files",
    twoFiles,
    { attachTo: created.id },
  );
  await page.goto(`/books/${book.id}`);
  const section = contentsRow(page, "Audiobook");
  const folder = await page.request
    .get(`/api/v1/books/${book.id}`)
    .then((res) => res.json())
    .then(
      (detail: { files: { path: string }[] }) =>
        detail.files.find((file) => file.path)?.path ?? "",
    );
  expect(existsSync(join(audiobookDir, folder))).toBe(true);

  await rowAction(page, section, "Remove this audiobook");
  const dialog = page.getByRole("dialog", { name: "Remove the audiobook?" });
  await dialog.getByRole("button", { name: "Remove" }).click();
  await expect(section).toHaveCount(0);
  await bookContents(page)
    .getByRole("button", { name: "Add", exact: true })
    .click();
  await expect(
    page.getByRole("menuitem", { name: "Add audiobook" }),
  ).toBeVisible();
  expect(existsSync(join(audiobookDir, folder))).toBe(false);
});

test("the library filters by audiobook", async ({ page, audiobookDir }) => {
  await setupAdmin(page);
  await createBook(page, { title: "Only Paper", copy: {} });
  await importAudiobook(page, audiobookDir, "Two Files", twoFiles);
  await page.goto("/library");
  const panel = await openFilters(page);
  await panel.getByRole("button", { name: "Audiobook", exact: true }).click();
  await closeFilters(page);
  await expect(page).toHaveURL(/format=audiobook/);
  await expect(page.getByRole("link", { name: /Two Files/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Only Paper/ })).toBeHidden();
});

test("the library says which books have an audiobook", async ({
  page,
  audiobookDir,
  isMobile,
}) => {
  await setupAdmin(page);
  const both = await createBook(page, { title: "Both Kinds", copy: {} });
  await addFile(page, both.id, {
    name: "book.epub",
    mimeType: "application/epub+zip",
    buffer: Buffer.from(buildEpub({ title: "Both Kinds" })),
  });
  await importAudiobook(page, audiobookDir, "Both Kinds", ["chaptered.mp3"], {
    attachTo: both.id,
  });
  await importAudiobook(page, audiobookDir, "Two Files", twoFiles);
  await page.goto("/library");

  const books = page.getByRole("list", { name: "Books" });
  const listenOnly = books.getByRole("link", { name: /Two Files/ });
  const format = (card: Locator, name: string) =>
    card.getByRole("img", { name, exact: true });
  await expect(format(listenOnly, "Audiobook")).toBeVisible();
  await expect(format(listenOnly, "E-book")).toHaveCount(0);
  const bothCard = books.getByRole("link", { name: /Both Kinds/ });
  await expect(format(bothCard, "E-book")).toBeVisible();
  await expect(format(bothCard, "Audiobook")).toBeVisible();

  if (isMobile) return; // The phone layout only has the grid.
  await page.getByRole("button", { name: "List", exact: true }).click();
  const row = page
    .getByRole("list", { name: "Books" })
    .getByRole("link", { name: /Two Files/ });
  await expect(format(row, "Audiobook")).toBeVisible();
  // Without a page count, the length stands in the Pages column.
  await expect(row.getByText(/^\d+ min$/)).toBeVisible();
  const bothRow = page
    .getByRole("list", { name: "Books" })
    .getByRole("link", { name: /Both Kinds/ });
  for (const name of ["Print", "E-book", "Audiobook"])
    await expect(format(bothRow, name)).toBeVisible();
});

test("the length is not edited while there is an audiobook", async ({
  page,
  audiobookDir,
}) => {
  await setupAdmin(page);
  const created = await createBook(page, {
    title: "Two Files",
    duration: 3_600_000,
    copy: {},
  });
  const book = await importAudiobook(
    page,
    audiobookDir,
    "Two Files",
    twoFiles,
    { attachTo: created.id },
  );
  await page.goto(`/books/${book.id}`);
  await editDetails(page);
  const dialog = page.getByRole("dialog", { name: "Edit details" });
  await expect(dialog.getByText("Length", { exact: true })).toBeVisible();
  await expect(dialog.getByLabel("Hours")).toBeHidden();
});

test("the e-book section leaves the audiobook alone", async ({
  page,
  audiobookDir,
}) => {
  await setupAdmin(page);
  const created = await createBook(page, { title: "Two Files", copy: {} });
  await importAudiobook(page, audiobookDir, "Two Files", twoFiles, {
    attachTo: created.id,
  });
  const epub = (title: string) => ({
    name: "book.epub",
    mimeType: "application/epub+zip",
    buffer: Buffer.from(buildEpub({ title })),
  });
  await addFile(page, created.id, epub("Two Files"));
  await page.goto(`/books/${created.id}`);

  const ebooks = contentsRow(page, /^E-book · /);
  const audiobook = contentsRow(page, "Audiobook");
  await expect(ebooks).toHaveCount(1);
  await expect(ebooks).toContainText("E-book · EPUB");
  await expect(ebooks.getByText("2 files")).toBeHidden();

  await bookContents(page)
    .getByLabel("Upload e-book")
    .setInputFiles(epub("Two Files, revised"));
  const dialog = page.getByRole("dialog", {
    name: "Replace the EPUB file of Two Files?",
  });
  await dialog.getByRole("button", { name: "Replace" }).click();
  await expect(dialog).toBeHidden();
  await expect(ebooks).toHaveCount(1);
  await expect(audiobook.getByText("2 files")).toBeVisible();
});

test("adding an audiobook from the import folder", async ({
  page,
  audiobookDir,
}) => {
  await setupAdmin(page);
  await placeInImport(audiobookDir, "Two Files", twoFiles);
  await page.goto("/library?add=true");
  const dialog = page.getByRole("dialog", { name: "Add a book" });
  await dialog.getByRole("tab", { name: "Upload a file" }).click();
  await expect(dialog.getByText("From the import folder")).toBeVisible();
  const entry = dialog.getByRole("button", { name: /Two Files/ });
  await expect(entry).toContainText("2 files");
  await expect(entry).toContainText(/\d+ min/);
  await entry.click();

  await expect(dialog.getByText("Ada Author").last()).toBeVisible();
  await expect(dialog).toContainText(/With the audiobook Two Files \(.+\)/);
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog).toBeHidden();
  await dismissToast(page);

  await page.getByRole("link", { name: /Two Files/ }).click();
  const section = contentsRow(page, "Audiobook");
  await expect(section.getByText("2 files")).toBeVisible();
});

test("an audiobook brings its subtitle and a new series, which the form can change", async ({
  page,
  audiobookDir,
}) => {
  await setupAdmin(page);
  copyWithToneTags(
    "book.m4b",
    join(audiobookDir, "_import", "Guards.m4b"),
    {
      SUBTITLE: "A Novel",
      SERIES: "Discworld",
      PART: "8",
      LANGUAGE: "English",
    },
    { "©nam": "Guards! Guards!" },
  );
  await page.goto("/library?add=true");
  const dialog = page.getByRole("dialog", { name: "Add a book" });
  await dialog.getByRole("tab", { name: "Upload a file" }).click();
  await dialog.getByRole("button", { name: /Guards/ }).click();
  await expect(dialog.getByText(/English · Discworld #8 ·/)).toBeVisible();

  await dialog.getByRole("button", { name: "Not the right book?" }).click();
  await expect(dialog.getByLabel("Subtitle")).toHaveValue("A Novel");
  await expect(dialog.getByRole("combobox", { name: "Series" })).toHaveValue(
    "Discworld",
  );
  await dialog.getByLabel("Number").fill("9");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog).toBeHidden();
  await dismissToast(page);

  await page.getByRole("link", { name: /Guards! Guards!/ }).click();
  await expect(page.getByText("Book 9 of Discworld")).toBeVisible();
});

test("an imported audiobook matching a book attaches to it", async ({
  page,
  audiobookDir,
}) => {
  await setupAdmin(page);
  const existing = await createBook(page, {
    title: "Two Files",
    authors: ["Ada Author"],
    copy: {},
  });
  await placeInImport(audiobookDir, "Two Files", twoFiles);
  await page.goto("/library?add=true");
  const dialog = page.getByRole("dialog", { name: "Add a book" });
  await dialog.getByRole("tab", { name: "Upload a file" }).click();
  await dialog.getByRole("button", { name: /Two Files/ }).click();

  await expect(
    dialog.getByRole("region", { name: "Same book?" }),
  ).toContainText("Two Files");
  await dialog.getByRole("button", { name: "Add to that book" }).click();
  await expect(dialog).toBeHidden();

  await page.goto(`/books/${existing.id}`);
  const section = contentsRow(page, "Audiobook");
  await expect(section.getByText("2 files")).toBeVisible();
});

test("adding an audiobook to a book that has one says what is replaced", async ({
  page,
  audiobookDir,
}) => {
  await setupAdmin(page);
  const existing = await createBook(page, {
    title: "Two Files",
    authors: ["Ada Author"],
    copy: {},
  });
  await importAudiobook(page, audiobookDir, "Chaptered", ["chaptered.mp3"], {
    attachTo: existing.id,
  });
  await placeInImport(audiobookDir, "Two Files", twoFiles);
  const dialog = await openUploadTab(page);
  await dialog.getByRole("button", { name: /Two Files/ }).click();

  await expect(dialog.getByText("Replace the audiobook?")).toBeVisible();
  await expect(
    dialog.getByText(/Deleted: 1 file, .+ In its place: 2 files, /),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Replace the audiobook" }).click();
  await expect(dialog).toBeHidden();

  await page.goto(`/books/${existing.id}`);
  const section = contentsRow(page, "Audiobook");
  await expect(section.getByText("2 files")).toBeVisible();
});

test("an import entry already in the library", async ({
  page,
  audiobookDir,
}) => {
  await setupAdmin(page);
  const book = await importAudiobook(page, audiobookDir, "Two Files", twoFiles);
  await placeInImport(audiobookDir, "Two Files Again", twoFiles);
  await page.goto("/library?add=true");
  const dialog = page.getByRole("dialog", { name: "Add a book" });
  await dialog.getByRole("tab", { name: "Upload a file" }).click();
  await dialog.getByRole("button", { name: /Two Files Again/ }).click();
  await expect(
    dialog.getByText("This audiobook is already in the library."),
  ).toBeVisible();
  await dialog.getByRole("link", { name: "Open that book" }).click();
  await expect(page).toHaveURL(new RegExp(`/books/${book.id}$`));
});

test("adding an audiobook to a book from its page", async ({
  page,
  audiobookDir,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Plain Book", copy: {} });
  await placeInImport(audiobookDir, "Two Files", twoFiles);
  await page.goto(`/books/${book.id}`);
  await addToBook(page, "Add audiobook");
  const dialog = page.getByRole("dialog", { name: "Add an audiobook" });
  await dialog.getByRole("button", { name: /Two Files/ }).click();
  await expect(dialog).toBeHidden();
  const section = contentsRow(page, "Audiobook");
  await expect(section.getByText("2 files")).toBeVisible();
  await expect(toasts(page)).toContainText("Added the audiobook");
  await bookContents(page)
    .getByRole("button", { name: "Add", exact: true })
    .click();
  await expect(
    page.getByRole("menuitem", { name: "Add audiobook" }),
  ).toHaveCount(0);
});

test("replacing the audiobook asks first", async ({ page, audiobookDir }) => {
  await setupAdmin(page);
  const book = await importAudiobook(page, audiobookDir, "Two Files", twoFiles);
  await placeInImport(audiobookDir, "Chaptered", ["chaptered.mp3"]);
  await page.goto(`/books/${book.id}`);
  const section = contentsRow(page, "Audiobook");
  await rowAction(page, section, "Upload a new version");
  await page
    .getByRole("dialog", { name: "Add an audiobook" })
    .getByRole("button", { name: /Chaptered/ })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Replace the audiobook of Two Files?",
  });
  await dialog.getByRole("button", { name: "Replace" }).click();
  await expect(dialog).toBeHidden();
  await expect(section.getByText("1 file")).toBeVisible();
  await expect(toasts(page)).toContainText("Replaced the audiobook");
});

test("chosen files replace the audiobook only after the question", async ({
  page,
  audiobookDir,
}) => {
  await setupAdmin(page);
  const book = await importAudiobook(page, audiobookDir, "Chaptered", [
    "chaptered.mp3",
  ]);
  let uploads = 0;
  page.on("request", (request) => {
    if (/\/api\/v1\/uploads$/.test(request.url())) uploads += 1;
  });
  await page.goto(`/books/${book.id}`);
  const section = contentsRow(page, "Audiobook");
  await rowAction(page, section, "Upload a new version");
  await page.getByLabel("Choose files").setInputFiles(fixturePaths);
  const question = page.getByRole("dialog", {
    name: /Replace the audiobook of/,
  });
  await question.getByRole("button", { name: "Keep the old one" }).click();
  await expect(question).toBeHidden();
  expect(uploads).toBe(0);

  await rowAction(page, section, "Upload a new version");
  await page.getByLabel("Choose files").setInputFiles(fixturePaths);
  await question.getByRole("button", { name: "Replace" }).click();
  await expect(question).toBeHidden();
  await expect(section.getByText("2 files")).toBeVisible();
  await expect(toasts(page)).toContainText("Replaced the audiobook");
});

test("an entry of the import folder shows the ring and is pressed once", async ({
  page,
  audiobookDir,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Plain Book", copy: {} });
  await placeInImport(audiobookDir, "Two Files", twoFiles);
  let presses = 0;
  const arrive = Promise.withResolvers<void>();
  await page.route(/\/api\/v1\/uploads$/, async (route) => {
    presses += 1;
    await arrive.promise;
    await route.continue();
  });
  await page.goto(`/books/${book.id}`);
  await addToBook(page, "Add audiobook");
  const entry = page
    .getByRole("dialog", { name: "Add an audiobook" })
    .getByRole("button", { name: /Two Files/ });
  await entry.click();
  await expect(entry).toHaveAttribute("aria-busy", "true");
  await entry.click({ force: true });
  arrive.resolve();
  await expect(contentsRow(page, "Audiobook")).toBeVisible();
  expect(presses).toBe(1);
});

test("an empty import folder says what to do", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/library?add=true");
  const dialog = page.getByRole("dialog", { name: "Add a book" });
  await dialog.getByRole("tab", { name: "Upload a file" }).click();
  await expect(dialog.getByText(/Nothing is waiting\./)).toBeVisible();
});

const fixturePaths = twoFiles.map((name) => join(audiobookFixtures, name));

async function openUploadTab(page: Page) {
  await page.goto("/library?add=true");
  const dialog = page.getByRole("dialog", { name: "Add a book" });
  await dialog.getByRole("tab", { name: "Upload a file" }).click();
  return dialog;
}

test("uploading an audiobook", async ({ page }) => {
  await setupAdmin(page);
  const dialog = await openUploadTab(page);
  await dialog.getByLabel("Choose files").setInputFiles(fixturePaths);
  await expect(dialog).toContainText(/With the audiobook Two Files \(.+\)/);
  await expect(dialog.getByText("Continuing an earlier upload.")).toBeHidden();
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog).toBeHidden();
  await dismissToast(page);

  await page.getByRole("link", { name: /Two Files/ }).click();
  const section = contentsRow(page, "Audiobook");
  await expect(section.getByText("2 files")).toBeVisible();
});

test("adding the next audiobook stays on the upload tab, and a bad file shows no old success", async ({
  page,
}) => {
  await setupAdmin(page);
  const dialog = await openUploadTab(page);
  const uploadTab = dialog.getByRole("tab", { name: "Upload a file" });

  await dialog.getByLabel("Choose files").setInputFiles(fixturePaths);
  await expect(dialog).toContainText(/With the audiobook Two Files/);
  await dialog.getByRole("button", { name: "Add and enter next" }).click();
  await expect(dialog.getByRole("status")).toHaveText("“Two Files” was added.");
  await expect(uploadTab).toHaveAttribute("aria-selected", "true");
  await expect(dialog).not.toContainText("With the audiobook");

  await dialog.getByLabel("Choose files").setInputFiles({
    name: "broken.m4b",
    mimeType: "audio/mp4",
    buffer: Buffer.from("not audio at all"),
  });
  await expect(
    dialog.getByText("A file could not be read. It may be damaged."),
  ).toBeVisible();
  await expect(dialog.getByRole("status")).toBeHidden();
});

test("an interrupted upload continues", async ({ page }) => {
  await setupAdmin(page);
  const id = await startAudiobookUpload(page, twoFiles);
  const fingerprint = (
    await Promise.all(
      twoFiles.map(async (name) => `${name}\t${await fixtureSize(name)}`),
    )
  )
    .sort()
    .join("\n");
  await page.addInitScript(
    (value) => localStorage.setItem("uploads.upload", value),
    JSON.stringify({ id, fingerprint }),
  );

  const dialog = await openUploadTab(page);
  await dialog.getByLabel("Choose files").setInputFiles(fixturePaths);
  await expect(dialog.getByText("Continuing an earlier upload.")).toBeVisible();
  await expect(dialog).toContainText("With the audiobook");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog).toBeHidden();
  await dismissToast(page);
  await page.getByRole("link", { name: /Two Files/ }).click();
  await expect(
    contentsRow(page, "Audiobook").getByText("2 files"),
  ).toBeVisible();
});

test("other files start a new upload", async ({ page }) => {
  await setupAdmin(page);
  const id = await startAudiobookUpload(page, twoFiles);
  await page.addInitScript(
    (value) => localStorage.setItem("uploads.upload", value),
    JSON.stringify({ id, fingerprint: "something else" }),
  );
  const dialog = await openUploadTab(page);
  await dialog.getByLabel("Choose files").setInputFiles(fixturePaths);
  await expect(dialog).toContainText("With the audiobook");
  await expect(dialog.getByText("Continuing an earlier upload.")).toBeHidden();
});

test("other files are refused", async ({ page }) => {
  await setupAdmin(page);
  const dialog = await openUploadTab(page);
  await dialog.getByLabel("Choose files").setInputFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("not audio"),
  });
  await expect(
    dialog.getByText("Only MP3, M4A and M4B files can be added."),
  ).toBeVisible();
});

test("a damaged audio file says it could not be read", async ({ page }) => {
  await setupAdmin(page);
  const dialog = await openUploadTab(page);
  await dialog.getByLabel("Choose files").setInputFiles({
    name: "broken.m4b",
    mimeType: "audio/mp4",
    buffer: Buffer.from("not audio at all"),
  });
  await expect(
    dialog.getByText("A file could not be read. It may be damaged."),
  ).toBeVisible();
  await expect(dialog.getByText(/Only MP3, M4A and M4B/)).toBeHidden();
});
