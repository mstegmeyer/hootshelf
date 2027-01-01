import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildEpub } from "../../apps/server/src/test/epub.ts";
import { coverBehind, createBook } from "../catalogue.ts";
import {
  contentsRow,
  expect,
  openSettings,
  setupAdmin,
  test,
} from "../fixtures.ts";

test("e-books in the import folder go into the library at once", async ({
  page,
  ebookDir,
}) => {
  await setupAdmin(page);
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
  await openSettings(page, "Import & export");
  await page.getByRole("link", { name: "Import e-books" }).click();
  await expect(
    page.getByRole("heading", { name: "Import e-books" }),
  ).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "What to do with First Import" }),
  ).toHaveValue("new");
  await expect(
    page.getByRole("combobox", { name: "What to do with Second Import" }),
  ).toHaveValue("new");

  await page.getByRole("button", { name: "Import 2 books" }).first().click();
  await expect(page.getByText("2 books imported.")).toBeVisible();
  await page.getByRole("link", { name: "Go to the library" }).click();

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
  await expect(
    page.getByRole("combobox", { name: "What to do with Third Import" }),
  ).toHaveValue("new");
});

test("e-books in the audiobooks' import folder are listed until version 2", async ({
  page,
  ebookDir,
  audiobookDir,
}) => {
  await setupAdmin(page);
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
  await page.getByRole("button", { name: "Import 2 books" }).first().click();
  await expect(page.getByText("2 books imported.")).toBeVisible();

  writeFileSync(
    join(ebookDir, "_import", "next.epub"),
    buildEpub({ title: "Next One", authors: ["Ada Author"] }),
  );
  await page.getByRole("button", { name: "Check again" }).click();
  await expect(
    page.getByRole("combobox", { name: "What to do with Next One" }),
  ).toHaveValue("new");
  await expect(note).toBeHidden();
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
  await page.getByRole("button", { name: "Import 45 books" }).first().click();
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
  await expect(page.getByText("10 books imported.")).toBeVisible();
  await expect(page.getByText(/^Stopped\./)).toBeVisible();
  await expect(pill).toBeHidden();
  expect(sent).toBe(10);
});

test("the menu says that an import has ended, and opens what came of it", async ({
  page,
  ebookDir,
}) => {
  await setupAdmin(page);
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
  await page.getByRole("button", { name: "Import 1 book" }).first().click();
  const menu = page.getByRole("navigation", { name: "Main" });
  await menu.getByRole("link", { name: "Loans" }).click();
  await expect(
    menu.getByRole("button", { name: "Importing books" }),
  ).toBeVisible();
  goOn();

  const ended = menu.getByRole("button", { name: "Import finished" });
  await expect(ended).toContainText("1 e-book");
  await ended.click();
  await expect(page.getByText("1 book imported.")).toBeVisible();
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
  await page.getByRole("button", { name: "Import 1 book" }).first().click();
  await expect(page.getByText("1 book imported.")).toBeVisible();
  await expect(ended).toBeVisible();

  await menu.getByRole("link", { name: "Loans" }).click();
  await expect(page.getByRole("heading", { name: "Loans" })).toBeVisible();
  await expect(ended).toBeHidden();
  put("Second Import");
  await page.goBack();
  await expect(
    page.getByRole("listitem").filter({ hasText: "Second Import" }),
  ).toBeVisible();
  await expect(page.getByText("1 book imported.")).toBeHidden();
});

test("the page's end stays where it is when the word of an ended import goes", async ({
  page,
  ebookDir,
}) => {
  await page.clock.install();
  await setupAdmin(page);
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
  await page.getByRole("button", { name: "Import 1 book" }).first().click();
  const menu = page.getByRole("navigation", { name: "Main" });
  await menu.getByRole("link", { name: "Library", exact: true }).click();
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
  const start = page.getByRole("button", { name: "Import 45 books" }).first();
  await expect(start).toBeEnabled();
  await expect(
    page.getByRole("combobox", { name: "What to do with Book 54" }),
  ).toHaveValue("new");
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
  const first = page.getByRole("combobox", { name: "What to do with Book 10" });
  await first.selectOption("skip");

  await page.unroute(nextParts);
  await retry.click();
  await expect(
    page.getByRole("button", { name: "Import 44 books" }).first(),
  ).toBeEnabled();
  await expect(first).toHaveValue("skip");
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
  const row = page.getByRole("listitem").filter({ hasText: "fox" });
  await page
    .getByRole("button", {
      name: "Fetch the details of Mr Fox from the catalogues",
    })
    .click();
  const revert = page.getByRole("button", {
    name: "Back to the details from the file",
  });
  await expect(revert).toBeVisible();
  await expect(row).toContainText("Fantastic Mr. Fox");
  await expect(row).toContainText("Catalogues");

  await revert.click();
  await expect(row).toContainText("Mr Fox");
  await expect(row).toContainText("R. Dahl");
  await expect(row).not.toContainText("Fantastic");

  await page
    .getByRole("button", {
      name: "Fetch the details of Mr Fox from the catalogues",
    })
    .click();
  await expect(revert).toBeVisible();
  await page.getByRole("button", { name: "Import 1 book" }).first().click();
  await expect(page.getByText("1 book imported.")).toBeVisible();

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
  const row = page.getByRole("listitem").filter({ hasText: "EPUB" });
  const fetchDetails = page.getByRole("button", {
    name: `Fetch the details of ${vorleser.title} from the catalogues`,
  });
  await fetchDetails.click();
  const dialog = page.getByRole("dialog", { name: "Which book is it?" });
  await expect(dialog).toContainText("Unknown");
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(row).toContainText("The catalogues are not sure");

  await row.getByRole("button", { name: /^Choose the book/ }).click();
  await dialog.getByRole("button", { name: /9783257229530/ }).click();
  await expect(dialog).toBeHidden();
  await expect(row).toContainText("Bernhard Schlink");
  await expect(row).toContainText("Catalogues");
  await expect(
    row.getByRole("button", { name: /^Choose another/ }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Import 1 book" }).first().click();
  await expect(page.getByText("1 book imported.")).toBeVisible();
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
  const row = page.getByRole("listitem").filter({ hasText: "EPUB" });
  await page
    .getByRole("button", {
      name: `Fetch the details of ${vorleser.title} from the catalogues`,
    })
    .click();
  await expect(row).toContainText(
    "The file’s ISBN belongs to “Fantastic Mr. Fox”. Found by title and author.",
  );

  await row.getByRole("button", { name: /^Choose another/ }).click();
  const dialog = page.getByRole("dialog", { name: "Which book is it?" });
  await expect(dialog.getByRole("searchbox")).toHaveValue(
    "Der Vorleser Schlink Bernhard",
  );
  await expect(
    dialog.getByRole("button", { name: /9780140328721/ }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: /9783257229530/ }).click();
  await expect(dialog).toBeHidden();
  await expect(row).toContainText("Der Vorleser");
  await expect(row).not.toContainText("Found by");

  const request = page.waitForRequest(
    (sent) => sent.method() === "POST" && sent.url().endsWith("/import-batch"),
  );
  await page.getByRole("button", { name: "Import 1 book" }).first().click();
  expect((await request).postDataJSON().items[0].details).toMatchObject({
    isbns: ["9783257229530"],
  });
  await expect(page.getByText("1 book imported.")).toBeVisible();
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
  const row = page.getByRole("listitem").filter({ hasText: "EPUB" });
  await page
    .getByRole("button", { name: "Fetch details", exact: true })
    .click();
  await expect(row).toContainText("No catalogue knows this book.");
  await row.getByRole("button", { name: /^Choose the book/ }).click();
  const dialog = page.getByRole("dialog", { name: "Which book is it?" });
  await dialog.getByRole("searchbox").fill("978-1-4091-5054-1");
  await dialog.getByRole("button", { name: "Search" }).click();
  await expect(dialog).toBeHidden();
  await expect(row).toContainText("Catalogues");
  expect(answers).toBe(1);

  const chooseCover = row.getByRole("button", { name: /^Choose cover/ });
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
  await page.getByRole("button", { name: "Import 1 book" }).first().click();
  expect((await request).postDataJSON().items[0].details).toMatchObject({
    isbns: ["9781409150541"],
    coverUrl: coverBehind(image),
  });
  await expect(page.getByText("1 book imported.")).toBeVisible();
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
  await expect(
    page.getByText("2 new books have no details from the catalogues yet."),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Fetch details", exact: true })
    .click();

  const byTitle = page.getByRole("listitem").filter({ hasText: "Vorleser" });
  await expect(byTitle).toContainText("Found by title and author.");
  await expect(byTitle).toContainText(vorleser.title);
  const byIsbn = page.getByRole("listitem").filter({ hasText: "Fox" });
  await expect(byIsbn).toContainText("Catalogues");
  await expect(byIsbn).not.toContainText("Puffin");
  await expect(
    page.getByRole("listitem").filter({ hasText: "Letter" }),
  ).not.toContainText("Catalogues");
  await expect(
    page.getByRole("button", { name: "Fetch details", exact: true }),
  ).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Import 3 books" }).first(),
  ).toBeEnabled();
});
