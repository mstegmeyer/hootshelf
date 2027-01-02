import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { buildEpub } from "../../apps/server/src/test/epub.ts";
import { coverBehind, createBook } from "../catalogue.ts";
import {
  contentsRow,
  expect,
  openSettings,
  setupAdmin,
  test,
} from "../fixtures.ts";
import { toasts } from "../toast.ts";

test("e-books in the import folder go into the library at once", async ({
  page,
  ebookDir,
}) => {
  await setupAdmin(page);
  await findNothing(page);
  const importDir = join(ebookDir, "_import");
  mkdirSync(join(importDir, "Shelf"), { recursive: true });
  writeFileSync(
    join(importDir, "Shelf", "first.epub"),
    buildEpub({ title: "First Import", authors: ["Ada Author"] }),
  );
  writeFileSync(
    join(importDir, "second.epub"),
    buildEpub({ title: "Second Import", authors: ["Bea Writer"] }),
  );

  await page.goto("/library");
  await openSettings(page, "Files");
  await page.getByRole("link", { name: "Look through the e-books" }).click();
  await expect(
    page.getByRole("heading", { name: "Import e-books" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "2 ready." })).toBeVisible();
  await showReady(page);
  await expect(row(page, "First Import")).toBeVisible();
  await expect(row(page, "Second Import")).toBeVisible();

  await importButton(page, "Import 2 books").click();
  await expect(arrived(page, 2)).toBeVisible();
  await page.getByRole("link", { name: "Look at them" }).click();

  await expect(page.getByText("First Import").first()).toBeVisible();
  await expect(page.getByText("Second Import").first()).toBeVisible();
  await page.getByText("First Import").first().click();
  await expect(contentsRow(page, /^E-book · /)).toBeVisible();

  // Nothing is left to import. The upload tab leads there as well.
  await page.goto("/library?add=true");
  const dialog = page.getByRole("dialog", { name: "Add a book" });
  await dialog.getByRole("tab", { name: "Upload a file" }).click();
  await dialog.getByRole("link", { name: /^Many files/ }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/settings\/import-ebooks$/);
  await expect(
    page.getByText("The import folder holds no e-books."),
  ).toBeVisible();
  writeFileSync(
    join(importDir, "third.epub"),
    buildEpub({ title: "Third Import", authors: ["Cai Poet"] }),
  );
  await page.getByRole("button", { name: "Check again" }).click();
  await expect(page.getByRole("heading", { name: "1 ready." })).toBeVisible();
});

test("e-books in the audiobooks' import folder are listed until version 2", async ({
  page,
  ebookDir,
  audiobookDir,
}) => {
  await setupAdmin(page);
  await findNothing(page);
  for (const [folder, title] of [
    [ebookDir, "New Place"],
    [audiobookDir, "Old Place"],
  ] as const) {
    mkdirSync(join(folder, "_import"), { recursive: true });
    writeFileSync(
      join(folder, "_import", "book.epub"),
      buildEpub({ title, authors: ["Ada Author"] }),
    );
  }
  const note = page.getByText(/Version 2 will no longer look there/);

  await page.goto("/settings/import-ebooks");
  await expect(note).toBeVisible();
  await importButton(page, "Import 2 books").click();
  await expect(arrived(page, 2)).toBeVisible();

  writeFileSync(
    join(ebookDir, "_import", "next.epub"),
    buildEpub({ title: "Next One", authors: ["Ada Author"] }),
  );
  await page.getByRole("button", { name: "Check again" }).click();
  await showReady(page);
  await expect(row(page, "Next One")).toBeVisible();
  await expect(note).toBeHidden();
});

/** The stub's search finds its book for any author, which would ask for a decision. */
const findNothing = (page: Page) =>
  page.route("**/api/v1/uploads/import-*/lookup*", (route) =>
    route.fulfill({
      json: { foundBy: null, match: null, candidates: [], doubtfulIsbns: [] },
    }),
  );

/** The rows of what is ready are folded away until asked for. */
const showReady = (page: Page) =>
  page
    .getByRole("region", { name: /ready\.$/ })
    .getByRole("button", { name: "Show the list" })
    .click();

const row = (page: Page, text: string | RegExp) =>
  page.getByRole("listitem").filter({ hasText: text });

const importButton = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

const arrived = (page: Page, count: number) =>
  page.getByRole("heading", {
    name: `${count} new book${count === 1 ? "" : "s"} in your library`,
  });

/** 45 books, "Book 10" to "Book 54": the page loads them in three parts. */
function fillImportFolder(ebookDir: string) {
  const importDir = join(ebookDir, "_import");
  mkdirSync(importDir, { recursive: true });
  for (let i = 10; i < 55; i++) {
    writeFileSync(
      join(importDir, `Book ${i}.pdf`),
      `%PDF-1.4\n% book ${i}\n%%EOF\n`,
    );
  }
}

test("looking into the empty import folder again keeps the focus and says what went wrong", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/settings/import-ebooks");
  const empty = page.getByText("The import folder holds no e-books.");
  await expect(empty).toBeVisible();
  const again = page.getByRole("button", { name: "Check again" });
  const failed = Promise.withResolvers<void>();
  const answered = Promise.withResolvers<void>();
  const answers = [failed.promise, answered.promise];
  let asked = 0;
  await page.route("**/api/v1/uploads/import-batch*", async (route) => {
    const isFirst = asked === 0;
    await answers[asked++];
    if (isFirst) await route.fulfill({ status: 429 });
    else await route.continue();
  });

  await again.press("Enter");
  await expect(again).toHaveAttribute("aria-busy", "true");
  await expect(again).toBeFocused();
  await expect(empty).toBeVisible();
  failed.resolve();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(again).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(again).toHaveAttribute("aria-busy", "true");
  await expect(page.getByRole("alert")).toBeHidden();
  answered.resolve();
  await expect(again).toBeEnabled();
  await expect(again).toBeFocused();
  await expect(page.getByRole("alert")).toBeHidden();
  expect(asked).toBe(2);
});

test("an import goes on while other pages are open, and the menu leads back to it", async ({
  page,
  ebookDir,
  isMobile,
}) => {
  await setupAdmin(page);
  fillImportFolder(ebookDir);
  let sent = 0;
  let goOn = () => {};
  const held = new Promise<void>((resolve) => {
    goOn = resolve;
  });
  await page.route("**/api/v1/uploads/import-batch", async (route) => {
    if (route.request().method() === "POST" && ++sent > 9) await held;
    await route.continue();
  });
  await page.goto("/settings/import-ebooks");
  await importButton(page, "Import 45 books").click();
  await expect(page.getByText("Imported 9 of 45")).toBeVisible();

  const menu = page.getByRole("navigation", { name: "Main" });
  await menu.getByRole("link", { name: "Library", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
  const pill = menu.getByRole("button", { name: "Importing books" });
  await expect(pill).toContainText("45 e-books, 20%");
  if (isMobile) expect((await pill.boundingBox())?.height).toBe(40);

  await pill.click();
  await expect(page).toHaveURL(/\/settings\/import-ebooks$/);
  await expect(page.getByText("Imported 9 of 45")).toBeVisible();
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  goOn();
  await expect(arrived(page, 10)).toBeVisible();
  await expect(page.getByText(/^Stopped\./)).toBeVisible();
  await expect(pill).toBeHidden();
  expect(sent).toBe(10);
});

test("the menu says that an import has ended, and opens what came of it", async ({
  page,
  ebookDir,
}) => {
  await setupAdmin(page);
  await findNothing(page);
  const importDir = join(ebookDir, "_import");
  mkdirSync(importDir, { recursive: true });
  writeFileSync(
    join(importDir, "first.epub"),
    buildEpub({ title: "First Import", authors: ["Ada Author"] }),
  );
  let goOn = () => {};
  const held = new Promise<void>((resolve) => {
    goOn = resolve;
  });
  await page.route("**/api/v1/uploads/import-batch", async (route) => {
    if (route.request().method() === "POST") await held;
    await route.continue();
  });
  await page.goto("/settings/import-ebooks");
  await importButton(page, "Import 1 book").click();
  const menu = page.getByRole("navigation", { name: "Main" });
  await menu.getByRole("link", { name: "People" }).click();
  await expect(
    menu.getByRole("button", { name: "Importing books" }),
  ).toBeVisible();
  // The page counts as left only once the next one is there.
  await expect(
    page.getByRole("heading", { name: "People", level: 1 }),
  ).toBeVisible();
  goOn();

  const ended = menu.getByRole("button", { name: "Import finished" });
  await expect(ended).toContainText("1 new book");
  await ended.click();
  await expect(arrived(page, 1)).toBeVisible();
  await expect(ended).toBeHidden();
  await expect(page.getByRole("main")).toBeFocused();
  await page.getByRole("button", { name: "Check again" }).click();
  await expect(
    page.getByText("The import folder holds no e-books."),
  ).toBeVisible();
});

test("the import folder is read again after leaving what came of an import", async ({
  page,
  ebookDir,
}) => {
  await setupAdmin(page);
  await findNothing(page);
  const importDir = join(ebookDir, "_import");
  mkdirSync(importDir, { recursive: true });
  const put = (title: string) =>
    writeFileSync(
      join(importDir, `${title}.epub`),
      buildEpub({ title, authors: ["Ada Author"] }),
    );
  put("First Import");
  const menu = page.getByRole("navigation", { name: "Main" });
  const ended = menu.getByRole("button", { name: "Import finished" });
  await page.goto("/settings/import-ebooks");
  await importButton(page, "Import 1 book").click();
  await expect(arrived(page, 1)).toBeVisible();
  await expect(ended).toBeVisible();

  await menu.getByRole("link", { name: "People" }).click();
  await expect(
    page.getByRole("heading", { name: "People", level: 1 }),
  ).toBeVisible();
  await expect(ended).toBeHidden();
  put("Second Import");
  await page.goBack();
  await showReady(page);
  await expect(row(page, "Second Import")).toBeVisible();
  await expect(arrived(page, 1)).toBeHidden();
});

test("the page's end stays where it is when the word of an ended import goes", async ({
  page,
  ebookDir,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  await findNothing(page);
  for (let i = 10; i < 40; i++) {
    await createBook(page, { title: `Book ${i}`, copy: {} });
  }
  const importDir = join(ebookDir, "_import");
  mkdirSync(importDir, { recursive: true });
  writeFileSync(
    join(importDir, "first.epub"),
    buildEpub({ title: "First Import", authors: ["Ada Author"] }),
  );
  let goOn = () => {};
  const held = new Promise<void>((resolve) => {
    goOn = resolve;
  });
  await page.route("**/api/v1/uploads/import-batch", async (route) => {
    if (route.request().method() === "POST") await held;
    await route.continue();
  });
  await page.goto("/settings/import-ebooks");
  await importButton(page, "Import 1 book").click();
  const menu = page.getByRole("navigation", { name: "Main" });
  await menu.getByRole("link", { name: "Library", exact: true }).click();
  // The page counts as left only once the next one is there.
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
  goOn();
  const ended = menu.getByRole("button", { name: "Import finished" });
  await expect(ended).toBeVisible();
  await expect(page.getByRole("link", { name: /First Import/ })).toBeVisible();

  const last = page.getByRole("link", { name: /Book 10/ });
  const bottom = () =>
    last.evaluate((link) => link.getBoundingClientRect().bottom);
  await expect(async () => {
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(200);
    const left = await page.evaluate(
      () => document.documentElement.scrollHeight - innerHeight - scrollY,
    );
    expect(left).toBeLessThan(1);
  }).toPass();
  const before = await bottom();
  await page.clock.fastForward(61_000);
  await expect(ended).toBeHidden();
  // The page gets its room a frame later.
  await page.waitForTimeout(200);
  expect(await bottom()).toBe(before);
});

test("a large import folder is offered as a whole", async ({
  page,
  ebookDir,
}) => {
  await setupAdmin(page);
  fillImportFolder(ebookDir);
  // A busy browser runs timers late, so an answer can come before the page
  // has drawn that it asked.
  await page.addInitScript(() => {
    const setTimer = window.setTimeout;
    window.setTimeout = ((run: TimerHandler, delay = 0, ...args: unknown[]) =>
      setTimer(run, delay + 400, ...args)) as typeof window.setTimeout;
  });

  await page.goto("/settings/import-ebooks");
  await expect(importButton(page, "Import 45 books")).toBeEnabled();
  await showReady(page);
  await expect(row(page, "Book 54")).toBeVisible();
  await expect(page.getByText("Reading the import folder…")).toBeHidden();
});

test("a part of the import folder that fails to load leaves the list and the choices", async ({
  page,
  ebookDir,
}) => {
  await setupAdmin(page);
  fillImportFolder(ebookDir);
  const nextParts = "**/api/v1/uploads/import-batch?*cursor=*";
  await page.route(nextParts, (route) => route.fulfill({ status: 429 }));

  await page.goto("/settings/import-ebooks");
  const retry = page.getByRole("button", { name: "Try again" });
  await expect(retry).toBeVisible();
  await showReady(page);
  await page.getByRole("button", { name: "Leave it out: Book 10" }).click();

  await page.unroute(nextParts);
  await retry.click();
  await expect(importButton(page, "Import 44 books")).toBeEnabled();
  await expect(row(page, "Book 10")).toContainText("Left out");
  await expect(retry).toBeHidden();
});

test("a book of the import folder takes the catalogues' details, or goes back to its own", async ({
  page,
  ebookDir,
}) => {
  await setupAdmin(page);
  const importDir = join(ebookDir, "_import");
  mkdirSync(importDir, { recursive: true });
  writeFileSync(
    join(importDir, "fox.epub"),
    buildEpub({ title: "Mr Fox", authors: ["R. Dahl"], isbn: "9780140328721" }),
  );

  await page.goto("/settings/import-ebooks");
  await showReady(page);
  const fox = row(page, "fox");
  const revert = page.getByRole("button", {
    name: "Back to the details from the file",
  });
  await expect(revert).toBeVisible();
  await expect(fox).toContainText("Fantastic Mr. Fox");
  await expect(fox).toContainText("Catalogues");

  await revert.click();
  await expect(fox).toContainText("Mr Fox");
  await expect(fox).toContainText("R. Dahl");
  await expect(fox).not.toContainText("Fantastic");

  await page
    .getByRole("button", {
      name: "Fetch the details of Mr Fox from the catalogues",
    })
    .click();
  await expect(revert).toBeVisible();
  await importButton(page, "Import 1 book").click();
  await expect(arrived(page, 1)).toBeVisible();

  const res = await page.request.get("/api/v1/books?q=9780140328721");
  const [book] = (
    (await res.json()) as {
      items: { title: string; authors: string[] }[];
    }
  ).items;
  expect(book?.title).toBe("Fantastic Mr. Fox");
  expect(book?.authors).not.toEqual(["R. Dahl"]);
});

/** Der Vorleser, the book that the stub's search finds, without an ISBN. */
const vorleser = {
  title: "Der Vorleser (German Edition)",
  authors: ["Schlink, Bernhard"],
};

test("a book without an ISBN is chosen from what the catalogues find", async ({
  page,
  ebookDir,
}) => {
  await setupAdmin(page);
  const importDir = join(ebookDir, "_import");
  mkdirSync(importDir, { recursive: true });
  writeFileSync(
    join(importDir, "book.epub"),
    buildEpub({ ...vorleser, authors: ["Unknown"] }),
  );

  await page.goto("/settings/import-ebooks");
  await expect(
    page.getByRole("heading", { name: "1 needs a decision." }),
  ).toBeVisible();
  const asked = row(page, "could be one of these");
  await expect(asked).toContainText("Unknown");
  await asked.getByRole("button", { name: "Look for it" }).click();
  const search = asked.getByRole("region", { name: /^Which book is it\?/ });
  await search.getByRole("button", { name: "Close" }).click();
  await expect(search).toBeHidden();

  await asked.getByRole("button", { name: /9783257229530/ }).click();
  await expect(toasts(page)).toContainText("One more is ready");
  await showReady(page);
  const chosen = row(page, "EPUB");
  await expect(chosen).toContainText("Bernhard Schlink");
  await expect(chosen).toContainText("Catalogues");
  await expect(
    chosen.getByRole("button", { name: /^Choose another/ }),
  ).toBeVisible();

  await importButton(page, "Import 1 book").click();
  await expect(arrived(page, 1)).toBeVisible();
  const res = await page.request.get("/api/v1/books?q=9783257229530");
  const { items } = (await res.json()) as { items: { title: string }[] };
  expect(items.map((book) => book.title)).toEqual(["Der Vorleser"]);
});

test("an ISBN of another book is found out by title and author", async ({
  page,
  ebookDir,
}) => {
  await setupAdmin(page);
  const importDir = join(ebookDir, "_import");
  mkdirSync(importDir, { recursive: true });
  writeFileSync(
    join(importDir, "book.epub"),
    buildEpub({ ...vorleser, isbn: "9780140328721" }),
  );

  await page.goto("/settings/import-ebooks");
  await showReady(page);
  const found = row(page, "EPUB");
  await expect(found).toContainText(
    "The file’s ISBN belongs to “Fantastic Mr. Fox”. Found by title and author.",
  );

  await found.getByRole("button", { name: /^Choose another/ }).click();
  const search = found.getByRole("region", { name: /^Which book is it\?/ });
  await expect(search.getByRole("searchbox")).toHaveValue(
    "Der Vorleser Schlink Bernhard",
  );
  await expect(
    search.getByRole("button", { name: /9780140328721/ }),
  ).toBeVisible();
  await search.getByRole("button", { name: /9783257229530/ }).click();
  await expect(search).toBeHidden();
  await expect(found).toContainText("Der Vorleser");
  await expect(found).not.toContainText("Found by");

  const request = page.waitForRequest(
    (sent) => sent.method() === "POST" && sent.url().endsWith("/import-batch"),
  );
  await importButton(page, "Import 1 book").click();
  expect((await request).postDataJSON().items[0].details).toMatchObject({
    isbns: ["9783257229530"],
  });
  await expect(arrived(page, 1)).toBeVisible();
  const wrong = await page.request.get("/api/v1/books?q=9780140328721");
  expect((await wrong.json()).items).toEqual([]);
});

test("a book no catalogue finds is looked up by the ISBN entered, and gets the cover of another edition", async ({
  page,
  ebookDir,
}) => {
  await setupAdmin(page);
  const importDir = join(ebookDir, "_import");
  mkdirSync(importDir, { recursive: true });
  writeFileSync(join(importDir, "book.epub"), buildEpub(vorleser));
  let answers = 0;
  await page.route("**/api/v1/uploads/import-batch/lookup*", (route) => {
    answers += 1;
    return route.fulfill({
      json: { foundBy: null, match: null, candidates: [], doubtfulIsbns: [] },
    });
  });

  await page.goto("/settings/import-ebooks");
  await showReady(page);
  const found = row(page, "EPUB");
  await expect(found).toContainText("No catalogue knows this book.");
  await found.getByRole("button", { name: /^Choose the book/ }).click();
  const search = found.getByRole("region", { name: /^Which book is it\?/ });
  await search.getByRole("searchbox").fill("978-1-4091-5054-1");
  await search.getByRole("button", { name: "Search" }).click();
  await expect(search).toBeHidden();
  await expect(found).toContainText("Catalogues");
  expect(answers).toBe(1);

  const chooseCover = found.getByRole("button", { name: /^Choose cover/ });
  await chooseCover.click();
  const picker = page.getByRole("dialog", { name: "Choose cover" });
  await expect(
    picker.getByRole("button", { name: "Upload image" }),
  ).toBeHidden();
  const other = picker
    .getByRole("region", { name: "Other editions" })
    .getByRole("button")
    .first();
  const image = await other.locator("img").getAttribute("src");
  await other.click();
  await picker.getByRole("button", { name: "Use this cover" }).click();
  await expect(chooseCover.locator("img")).toHaveAttribute("src", image ?? "");

  const request = page.waitForRequest(
    (sent) => sent.method() === "POST" && sent.url().endsWith("/import-batch"),
  );
  await importButton(page, "Import 1 book").click();
  expect((await request).postDataJSON().items[0].details).toMatchObject({
    isbns: ["9781409150541"],
    coverUrl: coverBehind(image),
  });
  await expect(arrived(page, 1)).toBeVisible();
});

test("the details of all new books are fetched at once", async ({
  page,
  ebookDir,
}) => {
  await setupAdmin(page);
  const importDir = join(ebookDir, "_import");
  mkdirSync(importDir, { recursive: true });
  writeFileSync(join(importDir, "a.epub"), buildEpub(vorleser));
  writeFileSync(
    join(importDir, "b.epub"),
    buildEpub({
      title: "Fantastic Mr. Fox (Puffin)",
      authors: ["R. Dahl"],
      text: "<p>ISBN 978-0-14-032872-1</p>",
    }),
  );
  // Nothing but a file name, which is not sent to the catalogues unasked.
  writeFileSync(join(importDir, "Letter.pdf"), "%PDF-1.4\n% c\n%%EOF\n");

  await page.goto("/settings/import-ebooks");
  await showReady(page);
  const byTitle = row(page, "Vorleser");
  await expect(byTitle).toContainText("Found by title and author.");
  await expect(byTitle).toContainText(vorleser.title);
  const byIsbn = row(page, "Fox");
  await expect(byIsbn).toContainText("Catalogues");
  await expect(byIsbn).not.toContainText("Puffin");
  await expect(row(page, "Letter")).not.toContainText("Catalogues");
  await expect(importButton(page, "Import 3 books")).toBeEnabled();
});

/** Three that are sure, and one that the catalogues are unsure of. */
function fillWithOneDoubt(ebookDir: string) {
  const importDir = join(ebookDir, "_import");
  mkdirSync(importDir, { recursive: true });
  for (const title of ["Alpha", "Beta", "Gamma"]) {
    writeFileSync(
      join(importDir, `${title}.epub`),
      buildEpub({ title, authors: [] }),
    );
  }
  writeFileSync(
    join(importDir, "doubt.epub"),
    buildEpub({ ...vorleser, authors: ["Unknown"] }),
  );
}

test("only what is ready is imported, and a decision is kept while away", async ({
  page,
  ebookDir,
}) => {
  await setupAdmin(page);
  fillWithOneDoubt(ebookDir);
  await page.goto("/settings/import-ebooks");
  const asked = row(page, "could be one of these");
  await expect(asked).toBeVisible();
  await importButton(page, "Import 3 books").click();
  await expect(arrived(page, 3)).toBeVisible();
  await page.getByRole("button", { name: "Back to the rest" }).click();

  await asked.getByRole("button", { name: "It is a new book" }).click();
  await expect(importButton(page, "Import 1 book")).toBeFocused();
  const menu = page.getByRole("navigation", { name: "Main" });
  await menu.getByRole("link", { name: "Library", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
  await page.goBack();
  await expect(importButton(page, "Import 1 book")).toBeVisible();
  await expect(asked).toBeHidden();
  await importButton(page, "Import 1 book").click();
  await expect(arrived(page, 1)).toBeVisible();
});

test("an import is started without waiting for the last lookup", async ({
  page,
  ebookDir,
}) => {
  await setupAdmin(page);
  const importDir = join(ebookDir, "_import");
  mkdirSync(importDir, { recursive: true });
  writeFileSync(
    join(importDir, "a.epub"),
    buildEpub({ title: "Hanging", authors: ["Ada Author"] }),
  );
  writeFileSync(
    join(importDir, "b.epub"),
    buildEpub({ title: "Quick", authors: [] }),
  );
  await page.route("**/api/v1/uploads/import-batch/lookup*", () => {});
  await page.goto("/settings/import-ebooks");
  const sent: unknown[] = [];
  page.on("request", (request) => {
    if (request.method() !== "POST") return;
    if (request.url().endsWith("/import-batch")) {
      sent.push(...request.postDataJSON().items);
    }
  });
  await importButton(page, "Import 2 books").click();
  await expect(page.getByText("Imported 1 of 2")).toBeVisible();
  await expect(arrived(page, 2)).toBeVisible({ timeout: 20_000 });
  // Without details the server looks the book up itself.
  expect(sent).toContainEqual({ key: "a.epub", action: "new" });
  const res = await page.request.get("/api/v1/books?q=Hanging");
  expect((await res.json()).items).toHaveLength(1);
});

test("looking a row up again and checking again keep the focus", async ({
  page,
  ebookDir,
}) => {
  await setupAdmin(page);
  const importDir = join(ebookDir, "_import");
  mkdirSync(importDir, { recursive: true });
  writeFileSync(
    join(importDir, "a.epub"),
    buildEpub({ title: "Alpha", authors: ["Ada Author"] }),
  );
  writeFileSync(join(importDir, "broken.epub"), "not an e-book");
  const answers: (() => void)[] = [];
  await page.route("**/api/v1/uploads/import-batch/lookup*", async (route) => {
    await new Promise<void>((resolve) => answers.push(resolve));
    await route.fulfill({ status: 429 });
  });
  await page.goto("/settings/import-ebooks");
  await showReady(page);
  const again = page.getByRole("button", {
    name: "Fetch the details of Alpha from the catalogues",
  });
  await expect.poll(() => answers.length).toBe(1);
  answers[0]?.();
  await expect(row(page, "Alpha")).toContainText("cannot be reached");
  await again.press("Enter");
  await expect(again).toHaveAttribute("aria-busy", "true");
  await expect(again).toBeFocused();
  await expect.poll(() => answers.length).toBe(2);
  answers[1]?.();
  await expect(again).not.toHaveAttribute("aria-busy", "true");
  await expect(again).toBeFocused();

  const checked = Promise.withResolvers<void>();
  await page.route("**/api/v1/uploads/import-batch?*", async (route) => {
    await checked.promise;
    await route.continue();
  });
  const check = page
    .getByRole("region", { name: "1 cannot be read." })
    .locator("..")
    .getByRole("button", { name: "Check again" });
  await check.press("Enter");
  await expect(check).toHaveAttribute("aria-busy", "true");
  await expect(check).toBeFocused();
  checked.resolve();
  await expect(check).not.toHaveAttribute("aria-busy", "true");
  await expect(check).toBeFocused();
});

test("picking an edition the library has adds the file to its book", async ({
  page,
  ebookDir,
}) => {
  await setupAdmin(page);
  await createBook(page, {
    title: "Der Vorleser",
    authors: ["Bernhard Schlink"],
    isbns: ["9783257229530"],
    copy: {},
  });
  const importDir = join(ebookDir, "_import");
  mkdirSync(importDir, { recursive: true });
  writeFileSync(
    join(importDir, "book.epub"),
    buildEpub({ title: "Vorleser", authors: ["Unknown"] }),
  );

  await page.goto("/settings/import-ebooks");
  await row(page, "could be one of these")
    .getByRole("button", { name: /9783257229530/ })
    .click();
  await showReady(page);
  await expect(row(page, "EPUB")).toContainText("Add to “Der Vorleser”");
  await importButton(page, "Import 1 book").click();
  await expect(arrived(page, 1)).toBeVisible();
  const res = await page.request.get("/api/v1/books?q=Vorleser");
  expect((await res.json()).items).toHaveLength(1);
});

test("the link to replace a file names the book that has the format", async ({
  page,
}) => {
  await setupAdmin(page);
  const match = (id: string, title: string, format: string) => ({
    book: { id, title, authors: [], isbns: [], coverUrl: null },
    reason: "title_author",
    copies: [],
    files: [{ format }],
  });
  await page.route("**/api/v1/uploads/import-batch?*", (route) =>
    route.fulfill({
      json: {
        items: [
          {
            key: "dune.epub",
            files: [{ path: "dune.epub", format: "epub", size: 1 }],
            book: {
              title: "Dune",
              authors: [],
              isbns: [],
              language: null,
              description: null,
              publishedYear: null,
              genreId: null,
              series: null,
            },
            fromCalibre: false,
            importFolder: "ebook",
            coverUrl: null,
            duplicateOf: null,
            matches: [
              match("1", "Dune Messiah", "pdf"),
              match("2", "Dune", "epub"),
            ],
            proposal: "skip",
            bookId: null,
            problem: { code: "format_exists", message: "" },
          },
        ],
      },
    }),
  );
  await page.goto("/settings/import-ebooks");
  await expect(
    page.getByRole("link", { name: "Replace its file on the page of Dune" }),
  ).toHaveAttribute("href", "/books/2");
});

test("a book that failed is named at the end, and the decisions stay", async ({
  page,
  ebookDir,
}) => {
  await setupAdmin(page);
  const importDir = join(ebookDir, "_import");
  mkdirSync(importDir, { recursive: true });
  for (const title of ["Alpha", "Beta", "Gamma"]) {
    writeFileSync(
      join(importDir, `${title}.epub`),
      buildEpub({ title, authors: [] }),
    );
  }
  await page.route("**/api/v1/uploads/import-batch", (route) => {
    const [{ key }] = route.request().postDataJSON().items;
    return key === "Beta.epub"
      ? route.fulfill({
          json: {
            results: [{ key, bookId: null, error: { code: "isbn_taken" } }],
          },
        })
      : route.fallback();
  });

  await page.goto("/settings/import-ebooks");
  await showReady(page);
  await page.getByRole("button", { name: "Leave it out: Gamma" }).click();
  await importButton(page, "Import 2 books").click();
  await expect(arrived(page, 1)).toBeVisible();
  await expect(row(page, "Beta")).toContainText("Another book has this ISBN");
  await page.getByRole("button", { name: "Back to the rest" }).click();
  await showReady(page);
  await expect(row(page, "Gamma")).toContainText("Left out");
  await expect(
    page.getByRole("region", { name: "1 cannot be read." }),
  ).toContainText("Beta");
});

test("nothing joins a stopped import, and what it did not send stays", async ({
  page,
  ebookDir,
}) => {
  await setupAdmin(page);
  const importDir = join(ebookDir, "_import");
  mkdirSync(importDir, { recursive: true });
  for (const title of ["Alpha", "Beta", "Gamma"]) {
    writeFileSync(
      join(importDir, `${title}.epub`),
      buildEpub({ title, authors: [] }),
    );
  }
  const sent = Promise.withResolvers<void>();
  let posts = 0;
  await page.route("**/api/v1/uploads/import-batch", async (route) => {
    posts += 1;
    await sent.promise;
    await route.fallback();
  });

  await page.goto("/settings/import-ebooks");
  await showReady(page);
  await page.getByRole("button", { name: "Leave it out: Gamma" }).click();
  await importButton(page, "Import 2 books").click();
  await page.getByRole("button", { name: "Stop" }).click();
  await page.getByRole("button", { name: "Put it back in: Gamma" }).click();
  const more = importButton(page, "Import 1 more");
  await expect(more).toHaveAttribute("aria-busy", "true");
  await more.click({ force: true });
  sent.resolve();
  await expect(arrived(page, 1)).toBeVisible();
  expect(posts).toBe(1);
  await page.getByRole("button", { name: "Back to the rest" }).click();
  await expect(importButton(page, "Import 2 books")).toBeVisible();
});

test("a book that turns unsure during the import is asked about", async ({
  page,
  ebookDir,
}) => {
  await setupAdmin(page);
  const importDir = join(ebookDir, "_import");
  mkdirSync(importDir, { recursive: true });
  writeFileSync(
    join(importDir, "doubt.epub"),
    buildEpub({ ...vorleser, authors: ["Unknown"] }),
  );
  const asked = Promise.withResolvers<void>();
  await page.route("**/api/v1/uploads/import-batch/lookup*", async (route) => {
    await asked.promise;
    await route.continue();
  });

  await page.goto("/settings/import-ebooks");
  await importButton(page, "Import 1 book").click();
  await expect(page.getByText("Imported 0 of 1")).toBeVisible();
  asked.resolve();
  const question = row(page, "could be one of these");
  await expect(question.getByRole("button").first()).toBeFocused();
  await expect(page.getByRole("heading", { name: /new book/ })).toBeHidden();
});

test("the end of an import says what still needs a decision", async ({
  page,
  ebookDir,
}) => {
  await setupAdmin(page);
  fillWithOneDoubt(ebookDir);
  const asked = Promise.withResolvers<void>();
  await page.route("**/api/v1/uploads/import-batch/lookup*", async (route) => {
    await asked.promise;
    await route.continue();
  });
  await page.goto("/settings/import-ebooks");
  await importButton(page, "Import 4 books").click();
  await expect(page.getByText("Imported 3 of 4")).toBeVisible();
  asked.resolve();
  await expect(arrived(page, 3)).toBeVisible();
  await expect(
    page.getByText("1 needs a decision.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Back to the rest" }).click();
  await expect(row(page, "could be one of these")).toBeVisible();
});

test("the focus goes to the next decision", async ({ page, ebookDir }) => {
  await setupAdmin(page);
  const importDir = join(ebookDir, "_import");
  mkdirSync(importDir, { recursive: true });
  for (const name of ["a", "b", "c"]) {
    writeFileSync(
      join(importDir, `${name}.epub`),
      buildEpub({ ...vorleser, authors: [`Unknown ${name}`] }),
    );
  }
  await page.goto("/settings/import-ebooks");
  await expect(
    page.getByRole("heading", { name: "3 need a decision." }),
  ).toBeVisible();
  const questions = page.locator("[data-decision]");
  await questions
    .nth(1)
    .getByRole("button", { name: "It is a new book" })
    .click();
  await expect(questions).toHaveCount(2);
  await expect(questions.nth(1).getByRole("button").first()).toBeFocused();
  await questions.nth(1).getByRole("button", { name: "Leave it out" }).click();
  await expect(importButton(page, "Import 1 book")).toBeFocused();
});

test("catalogues that do not answer are asked again only on request", async ({
  page,
  ebookDir,
}) => {
  await setupAdmin(page);
  const importDir = join(ebookDir, "_import");
  mkdirSync(importDir, { recursive: true });
  for (const title of ["Alpha", "Beta", "Gamma", "Delta", "Epsilon"]) {
    writeFileSync(
      join(importDir, `${title}.epub`),
      buildEpub({ title, authors: ["Ada Author"] }),
    );
  }
  let asked = 0;
  await page.route("**/api/v1/uploads/import-batch/lookup*", (route) => {
    asked += 1;
    return route.fulfill({ status: 429 });
  });
  await page.goto("/settings/import-ebooks");
  const again = page.getByRole("button", { name: "Try again" });
  await expect(again).toBeVisible();
  await showReady(page);
  await page.getByRole("button", { name: "Leave it out: Alpha" }).click();
  expect(asked).toBe(3);
  await again.click();
  await expect.poll(() => asked).toBe(6);
});
