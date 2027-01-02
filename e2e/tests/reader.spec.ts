import { once } from "node:events";
import { type AddressInfo, createServer, type Server } from "node:net";
import type { Frame, Locator, Page } from "@playwright/test";
import { buildEpub, image } from "../../apps/server/src/test/epub.ts";
import { addFile, createBook } from "../catalogue.ts";
import { expect, setupAdmin, test } from "../fixtures.ts";
import { finishBook, setStatus } from "../reading.ts";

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

  // It opens at once, asking whether the book is being read.
  await expect(page).toHaveURL(new RegExp(`/read/${fileId}`));
  const question = page.getByText("Are you reading this book?");
  await expect(question).toBeVisible();
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.getByRole("button", { name: "Yes, track progress" }).click();
  await expect(question).toBeHidden();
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

  // Back to book page, then check "Continue" on Today.
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page).toHaveURL(new RegExp(`/books/${book.id}`));

  await page.goto("/today");
  const continueBtn = page.getByRole("button", { name: "Continue" });
  await expect(continueBtn).toBeVisible();
  await continueBtn.click();
  await expect(page).toHaveURL(new RegExp(`/read/${fileId}`));
  await expect(progress).toHaveText(afterTurns ?? "");
});

/** A book being read, with an EPUB and no place in it yet. */
async function bookBeingRead(page: Page) {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Emma",
    pageCount: 100,
    copy: {},
  });
  const updated = await addFile(page, book.id, multiChapterEpub("Emma"));
  await setStatus(page.request, book.id, "reading");
  return { bookId: book.id, fileId: updated.files[0]?.id ?? "" };
}

/** Saves a place the way another device does. */
async function readElsewhere(page: Page, fileId: string, fraction: number) {
  const save = await page.request.put(`/api/v1/reading/positions/${fileId}`, {
    data: { locator: "unknown", fraction, reachedAt: Date.now() },
  });
  expect(save.status()).toBe(200);
}

/** The first of the numbered words on the page, once there is one. */
const firstWord = (page: Page) =>
  page.evaluate(() => {
    const view = document.querySelector("foliate-view") as unknown as {
      lastLocation?: { range?: Range };
    };
    return view.lastLocation?.range?.toString().match(/w\d{4}/)?.[0];
  });

test("a passage has the same page number whatever the size of the window", async ({
  page,
}) => {
  const words = Array.from(
    { length: 1998 },
    (_, i) => `w${String(i).padStart(4, "0")} `,
  ).join("");
  const gap = `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="400"></svg>`;
  // Its 12000 characters are 24 for each of 500 pages.
  const text = `The words${words}End`;
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Emma",
    pageCount: 500,
    copy: {},
  });
  const added = await addFile(page, book.id, {
    name: "book.epub",
    mimeType: "application/epub+zip",
    buffer: Buffer.from(
      buildEpub({
        title: "Emma",
        text: `<h1>The words</h1>${gap.repeat(6)}<p>${words}</p><p>End</p>`,
      }),
    ),
  });
  const progress = page.getByTestId("reader-progress");
  const next = page.getByRole("button", { name: "Next page" });

  await page.goto(`/read/${added.files[0]?.id}`);
  await page.getByRole("button", { name: "Just looking" }).click();
  await expect(progress).toHaveText("Page 1 of 500");
  for (const size of [
    { width: 390, height: 700 },
    { width: 1280, height: 900 },
  ]) {
    await page.setViewportSize(size);
    await expect(async () => {
      await next.click();
      const word = (await firstWord(page)) ?? "none yet";
      expect(Number(word.slice(1))).toBeGreaterThan(200);
      const number = Math.floor(text.indexOf(word) / 24) + 1;
      await expect(progress).toHaveText(`Page ${number} of 500`, {
        timeout: 500,
      });
    }).toPass();
  }
});

test("a reload the moment the place is being saved keeps it", async ({
  page,
}) => {
  // Leaving the page can cancel a request without `keepalive` before it is out.
  await page.addInitScript(() => {
    const send = window.fetch;
    window.fetch = (input, init) => {
      const saves =
        init?.method === "PUT" && String(input).includes("/reading/positions/");
      if (!saves || sessionStorage.getItem("reloaded")) {
        return send(input, init);
      }
      sessionStorage.setItem("reloaded", "yes");
      location.reload();
      return init.keepalive ? send(input, init) : new Promise(() => {});
    };
  });
  // Without a page count no logged page can stand in for the lost place.
  await openEpub(page, "Emma", { text: paragraph("Only chapter", 60) });
  const progress = page.getByTestId("reader-progress");
  await expect(progress).toHaveText("0%");

  const reloaded = page.waitForEvent("load");
  await page.keyboard.press("ArrowRight");
  await expect(progress).not.toHaveText("0%");
  const reached = await progress.textContent();
  await reloaded;
  await expect(progress).toHaveText(reached ?? "");
});

test("the question comes back until it is answered", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Emma", copy: {} });
  const added = await addFile(page, book.id, multiChapterEpub("Emma"));
  await page.goto(`/read/${added.files[0]?.id}`);
  const question = page.getByText("Are you reading this book?");
  await expect(question).toBeVisible();

  await page.reload();
  await page.getByRole("button", { name: "Just looking" }).click();
  await expect(question).toBeHidden();

  await page.reload();
  await expect(page.getByTestId("reader-progress")).toBeVisible();
  await expect(question).toBeHidden();
});

test("a finished book opens quietly at its place", async ({ page }) => {
  const { bookId, fileId } = await bookBeingRead(page);
  await readElsewhere(page, fileId, 0.67);
  await finishBook(page.request, bookId, null);

  await page.goto(`/read/${fileId}`);

  await expect(page.getByTestId("reader-progress")).toHaveText(
    /^Page [6-9]\d of 100$/,
  );
  await expect(page.getByText("Are you reading this book?")).toBeHidden();
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("a turn pressed while the book still opens does not lose its place", async ({
  page,
}) => {
  const { fileId } = await bookBeingRead(page);
  await readElsewhere(page, fileId, 0.67);
  await page.addInitScript(() => {
    const press = () => {
      const progress = document.querySelector("[data-testid=reader-progress]");
      if (progress?.textContent) return;
      document
        .querySelector<HTMLElement>("button[aria-label='Next page']")
        ?.click();
      setTimeout(press);
    };
    press();
  });

  await page.goto(`/read/${fileId}`);

  await expect(page.getByTestId("reader-progress")).toHaveText(
    /^Page [6-9]\d of 100$/,
  );
});

test("a finished book is read again from the reader", async ({ page }) => {
  const { bookId, fileId } = await bookBeingRead(page);
  await finishBook(page.request, bookId, null);
  await page.goto(`/read/${fileId}`);

  const again = page.getByRole("button", { name: "Read again" });
  await againSlowly(page, again);
  await expect(again).toBeHidden();
  // Not left on the page's body.
  await expect(page.getByRole("button", { name: "Contents" })).toBeFocused();

  await page.goto(`/books/${bookId}`);
  await expect(page.getByText("Read once before")).toBeVisible();
});

test("reading a finished book again starts at its beginning", async ({
  page,
}) => {
  const { bookId, fileId } = await bookBeingRead(page);
  await readElsewhere(page, fileId, 0.67);
  await finishBook(page.request, bookId, null);
  await page.goto(`/read/${fileId}`);
  const progress = page.getByTestId("reader-progress");
  await expect(progress).toHaveText(/^Page [6-9]\d of 100$/);

  await page.getByRole("button", { name: "Read again" }).click();

  await expect(progress).toHaveText("Page 1 of 100");
  await expect(
    page.getByRole("button", { name: /^Back to page [6-9]\d$/ }),
  ).toBeVisible();
});

test("an abandoned book is picked up again from the reader", async ({
  page,
}) => {
  const { bookId, fileId } = await bookBeingRead(page);
  await setStatus(page.request, bookId, "abandoned");
  await page.goto(`/read/${fileId}`);

  const pickUp = page.getByRole("button", { name: "Pick up again" });
  await againSlowly(page, pickUp);
  await expect(pickUp).toBeHidden();
  await expect(page.getByRole("button", { name: "Contents" })).toBeFocused();
});

/** Presses `button` while the server takes its time, which shows the ring. */
async function againSlowly(page: Page, button: Locator) {
  let answer = () => {};
  const held = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route("**/api/v1/reading/books/*", async (route) => {
    if (route.request().method() === "PUT") await held;
    await route.fallback();
  });
  // By key, since a click in Safari gives a button no focus to keep.
  await button.press("Enter");
  await expect(button).toHaveAttribute("aria-busy", "true");
  await expect(button.locator("svg.animate-ring-turn")).toBeVisible();
  await expect(button).toBeFocused();
  answer();
}

test("the last page offers to finish the book, once", async ({ page }) => {
  const { bookId, fileId } = await bookBeingRead(page);
  await readElsewhere(page, fileId, 0.97);
  await page.goto(`/read/${fileId}`);
  const offer = page.getByText("You reached the last page.");
  const next = page.getByRole("button", { name: "Next page" });
  await expect(page.getByTestId("reader-progress")).toBeVisible();
  await expect(async () => {
    await next.click();
    await expect(offer).toBeVisible({ timeout: 1000 });
  }).toPass();

  // The last screen's number is that of its first page.
  const last = (await page.getByTestId("reader-progress").textContent()) ?? "";

  // The reader ignores a turn while it is still turning, and a reload may
  // open a screen before the last one.
  const toLast = () =>
    expect(async () => {
      const progress = page.getByTestId("reader-progress");
      if ((await progress.textContent()) !== last) await next.click();
      await expect(progress).toHaveText(last, { timeout: 1000 });
    }).toPass();

  await page.getByRole("button", { name: "Close" }).press("Enter");
  await expect(offer).toBeHidden();
  await expect(page.getByRole("button", { name: "Contents" })).toBeFocused();
  const back = page.getByRole("button", { name: "Previous page" });
  await expect(async () => {
    await back.click();
    await expect(page.getByTestId("reader-progress")).not.toHaveText(last, {
      timeout: 1000,
    });
  }).toPass();
  await toLast();
  await expect(offer).toBeHidden();

  // Also not after a reload.
  await page.reload();
  await toLast();
  await expect(offer).toBeHidden();

  // A new read-through gets its own.
  await finishBook(page.request, bookId, null);
  await setStatus(page.request, bookId, "reading");
  await page.reload();
  await toLast();
  await expect(offer).toBeVisible();
  await page.getByRole("button", { name: "Finish the book" }).press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/read/${fileId}`));
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByRole("button", { name: "Contents" })).toBeFocused();
  await page.goto(`/books/${bookId}`);
  await expect(page.getByText("Read once before")).toBeVisible();
});

test("a place that cannot be loaded is not replaced by page 1", async ({
  page,
}) => {
  const { fileId } = await bookBeingRead(page);
  await readElsewhere(page, fileId, 0.67);
  const place = `**/api/v1/reading/positions/${fileId}`;
  await page.route(place, (route) => route.fulfill({ status: 503 }));

  await page.goto(`/read/${fileId}`);
  const retry = page.getByRole("button", { name: "Try again" });
  // The request is retried a few times before it counts as failed.
  await expect(retry).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("reader-progress")).toBeHidden();

  await page.unroute(place);
  await retry.click();
  await expect(page.getByTestId("reader-progress")).toHaveText(
    /^Page [6-9]\d of 100$/,
  );
});

test("Continue opens at the place reached on another device meanwhile", async ({
  page,
}) => {
  const { fileId } = await bookBeingRead(page);
  await readElsewhere(page, fileId, 0.1);
  await page.goto(`/read/${fileId}`);
  const progress = page.getByTestId("reader-progress");
  await expect(progress).toHaveText(/^Page 1?\d of 100$/);
  await page.getByRole("button", { name: "Back" }).click();
  const open = page.getByRole("button", { name: "Continue" });
  await expect(open).toBeVisible();

  await readElsewhere(page, fileId, 0.67);
  await open.click();
  await expect(progress).toHaveText(/^Page [6-9]\d of 100$/);
});

test("a new window size is not saved as a new place", async ({ page }) => {
  const { fileId } = await bookBeingRead(page);
  await readElsewhere(page, fileId, 0.34);
  let saves = 0;
  page.on("request", (request) => {
    if (request.method() === "PUT" && request.url().endsWith(fileId)) saves++;
  });
  await page.goto(`/read/${fileId}`);
  await expect(page.getByTestId("reader-progress")).toHaveText(
    /^Page 3\d of 100$/,
  );

  await page.setViewportSize({ width: 600, height: 500 });
  // The book is laid out again in the next frame.
  await page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done)),
      ),
  );
  // Leaving the book sends what is not saved yet.
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page).toHaveURL(/\/books\//);
  expect(saves).toBe(0);
});

test("a request that fails in the background leaves the book open", async ({
  page,
}) => {
  const { fileId } = await bookBeingRead(page);
  await page.goto(`/read/${fileId}`);
  const progress = page.getByTestId("reader-progress");
  await expect(progress).toHaveText("Page 1 of 100");

  const info = `**/api/v1/files/${fileId}/info`;
  await page.route(info, (route) => route.fulfill({ status: 429 }));
  const failed = page.waitForResponse(info);
  // Coming back to the tab asks the server again.
  await page.evaluate(() =>
    window.dispatchEvent(new Event("visibilitychange")),
  );
  await failed;

  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(progress).not.toHaveText("Page 1 of 100");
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
  const logged = loggedProgress(page);
  await toc.getByRole("button", { name: /Chapter 1: Arrivals/ }).click();
  await expect(toc).toBeHidden();
  await expect(progress).toHaveText("Page 1 of 100");
  // Leaving the book sends what is pending.
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page).toHaveURL(/\/books\//);
  expect(logged).toEqual([]);
});

test("the footer names the page's chapter when chapters share a file", async ({
  page,
}) => {
  await openEpub(page, "A Christmas Carol", {
    chapters: [
      {
        href: "text/book.xhtml",
        title: "About this edition",
        body: `<h1>About this edition</h1>${paragraph("Front matter", 16)}
          <h2 id="ghost">Marley's Ghost</h2>${paragraph("Ghost", 60)}
          <h2 id="spirit">The First Spirit</h2>${paragraph("Spirit", 16)}`,
        parts: [
          { id: "ghost", title: "Marley's Ghost" },
          { id: "spirit", title: "The First Spirit" },
        ],
      },
    ],
  });
  const footer = page.getByRole("contentinfo");
  await expect(footer).toContainText("About this edition");

  const goTo = async (title: string) => {
    await page.getByRole("button", { name: "Contents" }).click();
    const contents = page.getByRole("dialog", { name: "Contents" });
    await contents.getByRole("button", { name: title }).click();
    await expect(contents).toBeHidden();
  };
  await goTo("The First Spirit");
  await expect(footer).toContainText("The First Spirit");
  await goTo("Marley's Ghost");
  await expect(footer).toContainText("Marley's Ghost");

  const progress = page.getByTestId("reader-progress");
  const chapterStart = (await progress.textContent()) ?? "";
  await page.keyboard.press("ArrowRight");
  await expect(progress).not.toHaveText(chapterStart);
  await expect(footer).toContainText("Marley's Ghost");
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
  await expect(
    page.getByRole("button", { name: "Read", exact: true }),
  ).toHaveCount(0);
});

/** The section in the reader, whose frame no locator reaches. */
const section = async (page: Page) => {
  await expect.poll(() => page.mainFrame().childFrames()).toHaveLength(1);
  return page.mainFrame().childFrames()[0] as Frame;
};

/** Adds the EPUB as a book being read, opens it and returns its first section. */
async function openEpub(
  page: Page,
  title: string,
  epub: Parameters<typeof buildEpub>[0],
) {
  await setupAdmin(page);
  const book = await createBook(page, { title, copy: {} });
  await setStatus(page.request, book.id, "reading");
  const updated = await addFile(page, book.id, {
    name: "book.epub",
    mimeType: "application/epub+zip",
    buffer: Buffer.from(buildEpub({ title, ...epub })),
  });
  await page.goto(`/read/${updated.files[0]?.id}`);
  return section(page);
}

test("a page opened from a link in a book cannot reach the reader's tab", async ({
  page,
  context,
}) => {
  await context.route("http://elsewhere.test/", (route) =>
    route.fulfill({ contentType: "text/html", body: "Elsewhere" }),
  );
  const first = await openEpub(page, "The Way Out", {
    text: '<p><a href="http://elsewhere.test/">Elsewhere</a></p>',
  });

  const opened = context.waitForEvent("page");
  await first.getByRole("link").click();
  const tab = await opened;
  await expect(tab.getByText("Elsewhere")).toBeVisible();
  expect(await tab.evaluate(() => window.opener)).toBeNull();
});

test.describe("a hostile EPUB", () => {
  test.use({ breaksPolicy: true });

  test("runs none of its scripts, whatever their form", async ({
    page,
    context,
  }) => {
    // Every script calls the API with its own kind.
    const call = (kind: string) => `fetch(origin+'/api/v1/ran/${kind}')`;
    const ran: string[] = [];
    context.on("request", (request) => {
      const kind = request.url().split("/api/v1/ran/")[1];
      if (kind) ran.push(kind);
    });

    const first = await openEpub(page, "The Trojan Horse", {
      cover: { data: await image("png"), type: "image/png" },
      text: `<link rel="stylesheet" href="../style.css"/>
      <h1>Beware of gifts</h1>
      <img alt="A horse" src="../images/cover.png"/>
      <a href="javascript:${call("link")}">Look inside</a>
      <script>${call("inline")}</script>
      <script src="../script.txt"></script>
      <img alt="" src="missing.png" onerror="${call("onerror")}"/>
      <svg xmlns="http://www.w3.org/2000/svg" onload="${call("onload")}"/>
      <iframe src="javascript:${call("address")}"/>
      <iframe srcdoc="&lt;script>${call("srcdoc")}&lt;/script>"/>
      <iframe src="frame.svg"/>
      <object data="object.svg" type="image/svg+xml"/>
      <embed src="embed.svg" type="image/svg+xml"/>`,
      files: [
        {
          id: "style",
          href: "style.css",
          type: "text/css",
          text: "h1 { color: rgb(1, 2, 3); }",
        },
        // Not declared as a script, which the reader would leave out.
        {
          id: "script",
          href: "script.txt",
          type: "text/plain",
          text: call("file"),
        },
        ...["frame", "object", "embed", "section"].map((kind) => ({
          id: kind,
          href: `text/${kind}.svg`,
          type: "image/svg+xml",
          text: `<svg xmlns="http://www.w3.org/2000/svg"><text>Drawn</text><script>${call(kind)}</script></svg>`,
        })),
      ],
      spine: ["section"],
    });
    await expect(first.getByText("Beware of gifts")).toBeVisible();
    await expect(first.getByRole("heading")).toHaveCSS("color", "rgb(1, 2, 3)");
    await expect(first.getByAltText("A horse")).toHaveJSProperty(
      "naturalWidth",
      60,
    );
    // The frame, the object and the embedded file.
    await expect(async () => {
      const drawings = first
        .childFrames()
        .filter((frame) => frame.url().startsWith("blob:"))
        .map((frame) => frame.locator("svg > text").allTextContents());
      const drawn = (await Promise.all(drawings)).flat();
      expect(drawn).toEqual(["Drawn", "Drawn", "Drawn"]);
    }).toPass({ timeout: 5000 });
    await first.getByRole("link").click();

    await expect(async () => {
      await page.keyboard.press("ArrowRight");
      const drawing = (await section(page)).locator("svg > text");
      await expect(drawing).toHaveText("Drawn", { timeout: 500 });
    }).toPass();

    await page.evaluate(() => fetch("/api/v1/ran/last"));
    expect(ran).toEqual(["last"]);
  });

  test("shows no page from elsewhere", async ({
    page,
    context,
    policyViolations,
  }) => {
    const shown: string[] = [];
    await context.route("http://*.elsewhere.test/**", (route) => {
      shown.push(route.request().url());
      return route.fulfill({
        contentType: "text/html",
        body: "Please sign in again",
      });
    });
    const refused = (host: string) =>
      expect(policyViolations.join()).toContain(`${host}.elsewhere.test`);

    await openEpub(page, "Greetings from Afar", {
      text: `<h1>Greetings from afar</h1>
        <iframe src="http://frame.elsewhere.test/"/>
        <object data="http://object.elsewhere.test/" type="text/html"/>`,
      files: [
        {
          id: "refresh",
          href: "text/refresh.xhtml",
          type: "application/xhtml+xml",
          text: `<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Away</title><meta http-equiv="refresh" content="0;url=http://refresh.elsewhere.test/"/></head><body><p>Away</p></body></html>`,
        },
      ],
      spine: ["refresh"],
    });
    await expect(async () => {
      refused("frame");
      refused("object");
    }).toPass({ timeout: 5000 });
    await expect(async () => {
      await page.keyboard.press("ArrowRight");
      refused("refresh");
    }).toPass({ timeout: 5000 });
    expect(shown).toEqual([]);
  });

  test("loads nothing from other servers", async ({
    page,
    context,
    policyViolations,
  }) => {
    // Unlike the event for a request, this leaves out what the policy stops.
    const asked: string[] = [];
    await context.route("http://*.elsewhere.test/**", (route) => {
      asked.push(route.request().url());
      return route.abort();
    });
    const at = (kind: string) => `http://${kind}.elsewhere.test/x`;

    const first = await openEpub(page, "Letters Home", {
      text: `<link rel="stylesheet" href="${at("sheet")}"/>
        <link rel="stylesheet" href="../style.css"/>
        <h1>Letters home</h1>
        <p style="background-image: url(${at("inline")})">First letter</p>
        <img alt="" src="${at("image")}"/>
        <img alt="" srcset="${at("srcset")} 1x"/>
        <video poster="${at("poster")}" src="${at("video")}"/>
        <audio src="${at("audio")}" preload="auto"/>
        <svg xmlns="http://www.w3.org/2000/svg"><image href="${at("drawing")}" width="9" height="9"/></svg>`,
      files: [
        {
          id: "style",
          href: "style.css",
          type: "text/css",
          text: `@import url(${at("import")});
            @font-face { font-family: Spy; src: url(${at("font")}); }
            h1 { font-family: Spy; background: url(${at("background")}); color: rgb(1, 2, 3); }`,
        },
      ],
    });
    await expect(first.getByRole("heading")).toHaveCSS("color", "rgb(1, 2, 3)");

    await expect(async () => {
      const violations = policyViolations.join();
      for (const kind of [
        "sheet",
        "inline",
        "image",
        "srcset",
        "poster",
        "video",
        "audio",
        "drawing",
        "import",
        "font",
        "background",
      ])
        expect(violations).toContain(`${kind}.elsewhere.test`);
    }).toPass({ timeout: 5000 });
    expect(asked).toEqual([]);
  });
});

test("a book's hints open no connection to other servers", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "webkit", "Chromium ignores the hints in tests");
  // The browser reports no request for such a connection.
  const connected: string[] = [];
  const listeners: Server[] = [];
  const hint = async (kind: string) => {
    const server = createServer((socket) => {
      connected.push(kind);
      socket.on("error", () => {}).destroy();
    });
    await once(server.listen(0, "127.0.0.1"), "listening");
    listeners.push(server);
    const { port } = server.address() as AddressInfo;
    return `<link rel="preconnect" href="http://127.0.0.1:${port}"/>`;
  };
  const escaped = (html: string) =>
    html.replaceAll("<", "&lt;").replaceAll('"', "&quot;");

  const first = await openEpub(page, "Letters Home", {
    text: `${await hint("chapter")}
      <h1>Letters home</h1>
      <iframe title="page" srcdoc="${escaped(await hint("srcdoc"))}"></iframe>
      <iframe title="file" src="../inside.html"></iframe>
      <iframe title="other" src="../inside.other"></iframe>`,
    files: [
      {
        id: "inside",
        href: "inside.html",
        type: "text/html",
        text: `<p>Inside</p><div><template shadowrootmode="open">${await hint("template")}</template></div>`,
      },
      {
        id: "other",
        href: "inside.other",
        type: "x/other",
        text: `<html><body>${await hint("other type")}<p>Other</p></body></html>`,
      },
    ],
  });
  // No locator reaches the frames in a chapter. WebKit on Linux leaves the one
  // of an unknown type empty.
  await expect
    .poll(() =>
      Promise.all(
        first
          .childFrames()
          .map((frame) => frame.evaluate(() => document.body?.textContent)),
      ),
    )
    .toContain("Inside");

  const control = await hint("control");
  await page.evaluate(
    (html) => document.head.insertAdjacentHTML("beforeend", html),
    control,
  );
  await expect.poll(() => connected).toContain("control");
  for (const server of listeners) server.close();
  expect(new Set(connected)).toEqual(new Set(["control"]));
});

/** Counts the progress the reader logs; leaving the book sends what is pending. */
function loggedProgress(page: Page) {
  const logged: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/progress")) {
      logged.push(request.url());
    }
  });
  return logged;
}

test("searching the book lists hits, and one of them is gone to and back from", async ({
  page,
  isMobile,
}) => {
  const { fileId } = await bookBeingRead(page);
  const logged = loggedProgress(page);
  await page.goto(`/read/${fileId}`);
  const progress = page.getByTestId("reader-progress");
  await expect(progress).toHaveText("Page 1 of 100");

  const button = page.getByRole("button", { name: "Search", exact: true });
  await button.click();
  const panel = page.getByRole("region", { name: "Search" });
  const field = panel.getByRole("searchbox", { name: "Search the book" });
  await expect(field).toBeFocused();
  // Neither case nor accents count.
  await field.fill("paràgraph 9.");
  await field.press("Enter");
  await expect(panel.getByRole("status")).toHaveText("3 results");
  await field.fill("THIRD CHAPTER paragraph 9.");
  await field.press("Enter");
  await expect(panel.getByRole("status")).toHaveText("1 result");

  const hit = panel.getByRole("listitem").getByRole("button");
  await expect(hit).toContainText("Chapter 3: Epilogue");
  await expect(hit.locator("mark")).toHaveText("Third chapter paragraph 9.");
  await hit.click();
  await expect(progress).toHaveText(/^Page [6-9]\d of 100$/);
  const back = page.getByRole("button", { name: "Back to page 1" });
  await expect(back).toBeVisible();

  // The search is still there when the panel is opened again.
  if (!isMobile) await button.click();
  await expect(panel).toBeHidden();
  await button.click();
  await expect(panel.getByRole("status")).toHaveText("1 result");
  await field.press("Escape");
  await expect(panel).toBeHidden();
  await expect(button).toBeFocused();

  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page).toHaveURL(/\/books\//);
  expect(logged).toEqual([]);
});

test("Ctrl+F opens the search, also from inside the book", async ({ page }) => {
  const first = await openEpub(page, "Emma", { text: "<p>Some words.</p>" });
  await expect(page.getByTestId("reader-progress")).toHaveText("0%");
  const panel = page.getByRole("region", { name: "Search" });
  const field = panel.getByRole("searchbox");

  await first.locator("body").press("Control+f");
  await expect(field).toBeFocused();
  await field.fill("words");
  await field.press("Escape");
  await expect(panel).toBeHidden();

  await page.keyboard.press("Meta+f");
  await expect(field).toBeFocused();
});

test("the slider moves through the book and offers the way back", async ({
  page,
}) => {
  const { fileId } = await bookBeingRead(page);
  const logged = loggedProgress(page);
  await page.goto(`/read/${fileId}`);
  const progress = page.getByTestId("reader-progress");
  await expect(progress).toHaveText("Page 1 of 100");
  const slider = page.getByRole("slider", { name: "Position in the book" });
  const back = page.getByRole("button", { name: "Back to page 1" });

  await slider.fill("70");
  await expect(progress).toHaveText(/^Page [67]\d of 100$/);
  await expect(page.getByRole("contentinfo")).toContainText("Chapter 3");
  await back.click();
  await expect(progress).toHaveText("Page 1 of 100");
  await expect(slider).toHaveValue("1");

  // In a book of 100 pages each press is one page further, and turns none
  // besides. A screen holds several pages, so the first ones may stay on it.
  await slider.focus();
  for (let value = 2; value <= 30; value++) {
    await slider.press("ArrowRight");
    await expect(slider).toHaveValue(String(value));
  }
  await expect(slider).toHaveAttribute("aria-valuetext", /^Page 30 of 100, /);
  await expect(progress).toHaveText(/^Page [123]\d of 100$/);
  await expect(back).toBeVisible();

  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page).toHaveURL(/\/books\//);
  expect(logged).toEqual([]);
});
