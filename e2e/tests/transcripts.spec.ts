import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Locator, Page } from "@playwright/test";
import { audiobookFixtures, importAudiobook } from "../catalogue.ts";
import {
  contentsRow,
  expect,
  rowAction,
  setupAdmin,
  test,
} from "../fixtures.ts";
import { toasts } from "../toast.ts";

const title = "Long Road";

const text = `WEBVTT

00:00:01.000 --> 00:00:02.000
Er ging hinaus.

00:00:12.000 --> 00:00:15.000
Und dann lag über den Wäldern tiefer

00:00:15.000 --> 00:00:18.000
Schnee, so weit man sah.
`;

const oneLine = "WEBVTT\n\n00:00:00.500 --> 00:00:01.000\nNeu.\n";

const vtt = (name: string, content = text) => ({
  name,
  mimeType: "text/vtt",
  buffer: Buffer.from(content),
});

const transcriptUrl = (fileId: string) => `/api/v1/files/${fileId}/transcript`;

/** The number of lines the server has, null without a transcript. */
async function storedLines(page: Page, fileId: string): Promise<number | null> {
  const res = await page.request.get(transcriptUrl(fileId));
  expect(res.status()).toBe(200);
  return (await res.json()).transcript?.lines ?? null;
}

async function storeTranscript(page: Page, fileId: string, content: string) {
  const url = transcriptUrl(fileId);
  const { createdAt } = await (await page.request.get(url)).json();
  const res = await page.request.put(url, {
    data: { createdAt, files: [{ name: "long.vtt", text: content }] },
  });
  expect(res.ok()).toBe(true);
}

/** An audiobook that has a transcript already. */
async function seedTranscript(page: Page, audiobookDir: string) {
  await setupAdmin(page);
  const book = await importAudiobook(page, audiobookDir, title, ["long.mp3"]);
  const fileId = book.files[0]?.id ?? "";
  await storeTranscript(page, fileId, text);
  return { bookId: book.id, fileId };
}

/** Presses "Remove" in what is folded under "More". */
async function removeTranscript(dialog: Locator) {
  await dialog.getByRole("button", { name: "More", exact: true }).click();
  await dialog.getByRole("button", { name: "Remove", exact: true }).click();
}

const undoRemoval = (page: Page) =>
  page
    .getByRole("dialog", { name: "Transcript" })
    .getByRole("button", { name: "Undo: Transcript removed" });

/** Notes what the page changes about the audiobook's transcript, in order. */
function noteChanges(page: Page, path: RegExp) {
  const sent: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET" && path.test(pathname)) {
      sent.push(request.method());
    }
  });
  return sent;
}

const bar = (page: Page) =>
  page.getByRole("region", { name: "Audiobook player" });

/** Where the player's controls are: in the bar, or at phone width in its sheet. */
async function controls(page: Page) {
  if (test.info().project.name === "desktop") return bar(page);
  await bar(page)
    .getByRole("button", { name: "Show the player controls" })
    .click();
  return page.getByRole("dialog", { name: title });
}

const playedSeconds = (page: Page) =>
  page
    .locator("audio")
    .evaluate((audio: HTMLAudioElement) => audio.currentTime);

async function openTranscript(
  page: Page,
  bookId: string,
  entry: "Add a transcript" | "Manage transcript" = "Add a transcript",
) {
  await page.goto(`/books/${bookId}`);
  await rowAction(page, contentsRow(page, "Audiobook"), entry);
  return page.getByRole("dialog", { name: "Transcript" });
}

/** Types a search into the Library and waits for the lines that answer it. */
async function searchLibrary(page: Page, q: string) {
  await page.goto("/library");
  const answer = page.waitForResponse((response) =>
    response.url().includes("/transcripts/search"),
  );
  await page.getByRole("searchbox", { name: "Search the library" }).fill(q);
  const { items } = await (await answer).json();
  await expect(page.getByText("No books match")).toBeVisible();
  return items;
}

const libraryLines = (page: Page) =>
  page.getByRole("region", { name: "In audiobooks" }).getByRole("listitem");

test("finding a line in an audiobook and playing from it", async ({
  page,
  audiobookDir,
}) => {
  await setupAdmin(page);
  const book = await importAudiobook(page, audiobookDir, title, ["long.mp3"]);

  const transcript = await openTranscript(page, book.id);
  const files = transcript.locator("input[type=file]");
  await files.setInputFiles([vtt("one.vtt"), vtt("two.vtt")]);
  await expect(transcript).toContainText(
    "This audiobook has one file, and you chose 2.",
  );
  await files.setInputFiles(vtt("long.vtt"));
  await transcript.getByRole("button", { name: "Save transcript" }).click();
  await expect(transcript.getByText(/^Added on .* 3 lines$/)).toBeVisible();
  await transcript.getByRole("button", { name: "Done" }).click();
  await expect(transcript).toBeHidden();

  await searchLibrary(page, "waldern tiefer schnee");
  await expect(libraryLines(page)).toHaveCount(1);
  await expect(libraryLines(page)).toContainText("0:12");
  await libraryLines(page).getByRole("button").click();
  await expect(bar(page)).toContainText(title);
  await expect(bar(page)).toContainText("Are you listening to this book?");
  await expect.poll(() => playedSeconds(page)).toBeGreaterThanOrEqual(10);
  expect(await playedSeconds(page)).toBeLessThan(15);

  const player = await controls(page);
  await player.getByRole("button", { name: "Transcript", exact: true }).click();
  const field = player.getByRole("searchbox", { name: "Search for a line" });
  const spoken = player.locator("[data-line]");
  await expect(spoken).toHaveCount(3);
  await field.fill("hinaus");
  await expect(spoken).toHaveCount(0);
  const hit = player.getByRole("button", { name: /Er ging hinaus/ });
  await expect(hit).toHaveCount(1);
  await field.press("Enter");
  await expect.poll(() => playedSeconds(page)).toBeLessThan(5);
  await expect(
    player.getByRole("button", { name: "Back to where you were" }),
  ).toBeVisible();
  await expect(field).toHaveValue("hinaus");
  await field.press("Escape");
  await expect(field).toHaveValue("");
  await expect(player.locator("[data-line][aria-current=true]")).toHaveText(
    "Er ging hinaus.",
  );

  const stored = await openTranscript(page, book.id, "Manage transcript");
  await removeTranscript(stored);
  await expect(undoRemoval(page)).toBeFocused();
  // Leaving the page sends the removal.
  await page.goto("about:blank");
  await expect
    .poll(() => storedLines(page, book.files[0]?.id ?? ""))
    .toBeNull();

  expect(await searchLibrary(page, "waldern tiefer schnee")).toEqual([]);
  await expect(libraryLines(page)).toHaveCount(0);
});

test("a removed transcript is nowhere to be read, and Undo brings it back", async ({
  page,
  audiobookDir,
}) => {
  await page.clock.install();
  const { bookId, fileId } = await seedTranscript(page, audiobookDir);
  const dialog = await openTranscript(page, bookId, "Manage transcript");
  const remove = dialog.getByRole("button", { name: "Remove", exact: true });
  await removeTranscript(dialog);
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expect(undoRemoval(page)).toBeFocused();
  await expect(dialog.getByRole("link", { name: /Download/ })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Upload it" })).toBeVisible();

  await dialog.getByRole("button", { name: "Close" }).click();
  await contentsRow(page, "Audiobook")
    .getByRole("button", { name: /^More/ })
    .click();
  await expect(
    page.getByRole("menuitem", { name: "Add a transcript" }),
  ).toBeVisible();
  await expect(
    page.getByRole("menuitem", { name: "Search for a line" }),
  ).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Add a transcript" }).click();

  await undoRemoval(page).click();
  await dialog.getByRole("button", { name: "More", exact: true }).click();
  await expect(remove).toBeVisible();
  expect(await storedLines(page, fileId)).toBe(3);

  await remove.click();
  await page.clock.fastForward(9_000);
  expect(await storedLines(page, fileId)).toBe(3);
  await page.clock.fastForward(1_000);
  await expect.poll(() => storedLines(page, fileId)).toBeNull();
  await expect(undoRemoval(page)).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Upload it" })).toBeVisible();
  // The focus is still in the window.
  await expect(dialog.locator(":focus")).toHaveCount(1);
});

test("the lines of a removed transcript leave the Library's search at once", async ({
  page,
  audiobookDir,
  isMobile,
}) => {
  const { bookId, fileId } = await seedTranscript(page, audiobookDir);
  const dialog = await openTranscript(page, bookId, "Manage transcript");
  await removeTranscript(dialog);
  await dialog.getByRole("button", { name: "Close" }).click();

  // Without loading the page, which would send the removal.
  await page
    .getByRole("link", { name: isMobile ? "Library" : /^Library/ })
    .first()
    .click();
  const answer = page.waitForResponse((response) =>
    response.url().includes("/transcripts/search"),
  );
  await page
    .getByRole("searchbox", { name: "Search the library" })
    .fill("waldern tiefer schnee");
  expect((await (await answer).json()).items).toHaveLength(1);
  await expect(page.getByText("No books match")).toBeVisible();
  await expect(libraryLines(page)).toHaveCount(0);
  expect(await storedLines(page, fileId)).toBe(3);
});

test("a removal that is refused brings the transcript back and says why", async ({
  page,
  audiobookDir,
}) => {
  await page.clock.install();
  const { bookId } = await seedTranscript(page, audiobookDir);
  await page.route("**/transcript?*", (route) =>
    route.request().method() === "DELETE"
      ? route.fulfill({
          status: 500,
          json: { error: { code: "internal", message: "broken" } },
        })
      : route.continue(),
  );
  const dialog = await openTranscript(page, bookId, "Manage transcript");
  const remove = dialog.getByRole("button", { name: "Remove", exact: true });
  await removeTranscript(dialog);
  await expect(undoRemoval(page)).toBeVisible();
  await page.clock.fastForward(10_000);
  await expect(toasts(page)).toContainText(
    "The transcript of “Long Road” could not be deleted. Something went wrong.",
  );
  await expect(remove).toBeVisible();
});

test("a transcript uploaded after a removal is not removed with the old one", async ({
  page,
  audiobookDir,
}) => {
  await page.clock.install();
  const { bookId, fileId } = await seedTranscript(page, audiobookDir);
  const changes = noteChanges(page, /\/transcript$/);
  const dialog = await openTranscript(page, bookId, "Manage transcript");
  await removeTranscript(dialog);
  await expect(undoRemoval(page)).toBeVisible();

  await dialog
    .locator("input[type=file]")
    .setInputFiles(vtt("new.vtt", oneLine));
  await dialog.getByRole("button", { name: "Save transcript" }).click();
  await expect(dialog.getByText(/^Added on .* 1 line$/)).toBeVisible();
  expect(changes).toEqual(["DELETE", "PUT"]);
  await page.clock.fastForward(20_000);
  await expect(dialog.getByText(/^Added on .* 1 line$/)).toBeVisible();
  expect(changes).toEqual(["DELETE", "PUT"]);
  expect(await storedLines(page, fileId)).toBe(1);
});

test("a transcript that somebody else stores meanwhile stays", async ({
  page,
  audiobookDir,
}) => {
  await page.clock.install();
  const { bookId, fileId } = await seedTranscript(page, audiobookDir);
  const dialog = await openTranscript(page, bookId, "Manage transcript");
  await removeTranscript(dialog);
  await expect(undoRemoval(page)).toBeVisible();
  await storeTranscript(page, fileId, oneLine);

  const answer = page.waitForResponse(
    (response) => response.request().method() === "DELETE",
  );
  await page.clock.fastForward(10_000);
  expect((await answer).status()).toBe(204);
  expect(await storedLines(page, fileId)).toBe(1);
  await expect(dialog.getByText(/^Added on .* 1 line$/)).toBeVisible();
});

test("a new version of an audiobook keeps the transcript it brings", async ({
  page,
  audiobookDir,
}) => {
  await page.clock.install();
  const { bookId, fileId } = await seedTranscript(page, audiobookDir);
  const changes = noteChanges(page, /\/transcript$|\/books\/[^/]+\/files$/);
  const dialog = await openTranscript(page, bookId, "Manage transcript");
  await removeTranscript(dialog);
  await dialog.getByRole("button", { name: "Close" }).click();

  await rowAction(page, contentsRow(page, "Audiobook"), "Upload a new version");
  await page.getByLabel("Choose files").setInputFiles([
    {
      name: "chaptered.mp3",
      mimeType: "audio/mpeg",
      buffer: await readFile(join(audiobookFixtures, "chaptered.mp3")),
    },
    vtt("chaptered.vtt", oneLine),
  ]);
  const question = page.getByRole("dialog", {
    name: /Replace the audiobook of/,
  });
  await question.getByRole("button", { name: "Replace" }).click();
  await expect(toasts(page)).toContainText("Replaced the audiobook");
  expect(changes).toEqual(["DELETE", "POST"]);
  await page.clock.fastForward(20_000);
  expect(await storedLines(page, fileId)).toBe(1);
});

test("adding an audiobook with its transcript", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/library?add=true");
  const dialog = page.getByRole("dialog", { name: "Add a book" });
  await dialog.getByRole("tab", { name: "Upload a file" }).click();
  await dialog.getByLabel("Choose files").setInputFiles([
    {
      name: "long.mp3",
      mimeType: "audio/mpeg",
      buffer: await readFile(join(audiobookFixtures, "long.mp3")),
    },
    vtt("long.vtt"),
  ]);
  await expect(dialog).toContainText("With the audiobook");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog).toBeHidden();

  await searchLibrary(page, "waldern tiefer schnee");
  await expect(libraryLines(page)).toHaveCount(1);
  await expect(libraryLines(page)).toContainText("0:12");
});

test("the book's own search opens the paused player at the field", async ({
  page,
  audiobookDir,
}) => {
  const { bookId } = await seedTranscript(page, audiobookDir);
  await page.goto(`/books/${bookId}`);
  await rowAction(page, contentsRow(page, "Audiobook"), "Search for a line");
  const field = page
    .getByRole("searchbox", { name: "Search for a line" })
    .locator("visible=true");
  await expect(field).toBeFocused();
  expect(
    await page
      .locator("audio")
      .evaluate((audio: HTMLAudioElement) => audio.paused),
  ).toBe(true);
});

test("the next lines move up for those of a removed transcript", async ({
  page,
  audiobookDir,
  isMobile,
}) => {
  const snow = `WEBVTT\n\n${[1, 2, 3]
    .map((at) => `00:00:0${at}.000 --> 00:00:0${at + 1}.000\nSchnee ${at}.\n`)
    .join("\n")}`;
  await setupAdmin(page);
  const books = [];
  // Two files, as the server refuses the same audio a second time.
  for (const [name, file] of [
    ["First Snow", "long.mp3"],
    ["Second Snow", "chaptered.mp3"],
  ] as const) {
    const book = await importAudiobook(page, audiobookDir, name, [file]);
    await storeTranscript(page, book.files[0]?.id ?? "", snow);
    books.push(book);
  }
  const found = await (
    await page.request.get("/api/v1/transcripts/search?q=schnee&limit=100")
  ).json();
  const shownFirst = books.find(({ id }) => id === found.items[0].bookId);

  const dialog = await openTranscript(
    page,
    shownFirst?.id ?? "",
    "Manage transcript",
  );
  await removeTranscript(dialog);
  await dialog.getByRole("button", { name: "Close" }).click();
  await page
    .getByRole("link", { name: isMobile ? "Library" : /^Library/ })
    .first()
    .click();
  await page
    .getByRole("searchbox", { name: "Search the library" })
    .fill("schnee");
  await expect(libraryLines(page)).toHaveCount(3);
});

/** Two audiobooks with transcripts; the server refuses the same audio twice. */
async function seedTwo(page: Page, audiobookDir: string) {
  await setupAdmin(page);
  const books = [];
  for (const [name, file] of [
    ["First Snow", "long.mp3"],
    ["Second Snow", "chaptered.mp3"],
  ] as const) {
    const book = await importAudiobook(page, audiobookDir, name, [file]);
    const fileId = book.files[0]?.id ?? "";
    // The second file is too short for the longer transcript.
    await storeTranscript(page, fileId, name === "First Snow" ? text : oneLine);
    books.push({ id: book.id, fileId, name });
  }
  return books as [(typeof books)[number], (typeof books)[number]];
}

/** Goes to another book without loading the app again. */
async function visit(page: Page, name: string) {
  await page
    .getByRole("link", { name: /^Library/ })
    .locator("visible=true")
    .first()
    .click();
  await page
    .getByRole("link", { name: new RegExp(name) })
    .first()
    .click();
}

const startListening = async (page: Page) => {
  await page
    .getByRole("button", { name: /^(Listen|Continue listening)$/ })
    .click();
  const looking = page.getByRole("button", { name: "Just looking" });
  await expect(looking).toBeVisible();
  await looking.click();
};

const searchField = (page: Page) =>
  page
    .getByRole("searchbox", { name: "Search for a line" })
    .locator("visible=true");

/** In the bar, or at phone width in its sheet, whichever is open already. */
const transcriptButton = (page: Page) =>
  page
    .getByRole("button", { name: "Transcript", exact: true })
    .locator("visible=true");

async function expandPlayer(page: Page) {
  if (test.info().project.name === "desktop") return;
  await bar(page)
    .getByRole("button", { name: "Show the player controls" })
    .click();
}

test("another audiobook starts its transcript afresh", async ({
  page,
  audiobookDir,
}) => {
  const [first, second] = await seedTwo(page, audiobookDir);
  await page.goto(`/books/${first.id}`);
  await startListening(page);
  await expandPlayer(page);
  await transcriptButton(page).click();
  await searchField(page).fill("hinaus");
  if (test.info().project.name !== "desktop") {
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
  }

  await visit(page, second.name);
  await startListening(page);
  await expandPlayer(page);
  await expect(searchField(page)).toHaveCount(0);
  await transcriptButton(page).click();
  await expect(searchField(page)).toHaveValue("");
});

test("a search asked for a book that another one overtakes is dropped", async ({
  page,
  audiobookDir,
}) => {
  const [first, second] = await seedTwo(page, audiobookDir);
  const release = Promise.withResolvers<void>();
  await page.route(`**/files/${first.fileId}/tracks`, async (route) => {
    await release.promise;
    await route.continue();
  });
  await page.goto(`/books/${first.id}`);
  await rowAction(page, contentsRow(page, "Audiobook"), "Search for a line");
  await visit(page, second.name);
  await startListening(page);
  const loaded = page.waitForResponse((response) =>
    response.url().endsWith(`/files/${first.fileId}/tracks`),
  );
  release.resolve();
  await loaded;

  await visit(page, first.name);
  await startListening(page);
  await expect(bar(page)).toContainText(first.name);
  await expect(
    page.getByRole("searchbox", { name: "Search for a line" }),
  ).toHaveCount(0);
});

test("the book's search brings the field back from under More", async ({
  page,
  audiobookDir,
  isMobile,
}) => {
  test.skip(isMobile, "the sheet covers the book's page");
  const { bookId } = await seedTranscript(page, audiobookDir);
  await page.goto(`/books/${bookId}`);
  await startListening(page);
  await transcriptButton(page).click();
  await bar(page).getByRole("button", { name: "More", exact: true }).click();
  await expect(searchField(page)).toHaveCount(0);
  await rowAction(page, contentsRow(page, "Audiobook"), "Search for a line");
  await expect(searchField(page)).toBeFocused();
});

test("the focus goes to what takes the place of More and Done", async ({
  page,
  audiobookDir,
}) => {
  const { bookId } = await seedTranscript(page, audiobookDir);
  await page.goto(`/books/${bookId}`);
  await startListening(page);
  await expandPlayer(page);
  const more = page
    .getByRole("button", { name: "More", exact: true })
    .locator("visible=true");
  await transcriptButton(page).click();
  await more.press("Enter");
  const done = page
    .getByRole("button", { name: "Done", exact: true })
    .locator("visible=true");
  await expect(done).toBeFocused();
  await done.press("Enter");
  await expect(more.first()).toBeFocused();
});
