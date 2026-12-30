import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { audiobookFixtures, importAudiobook } from "../catalogue.ts";
import {
  contentsRow,
  expect,
  rowAction,
  setupAdmin,
  test,
} from "../fixtures.ts";

const title = "Long Road";

const vtt = (name: string) => ({
  name,
  mimeType: "text/vtt",
  buffer: Buffer.from(`WEBVTT

00:00:01.000 --> 00:00:02.000
Er ging hinaus.

00:00:12.000 --> 00:00:15.000
Und dann lag über den Wäldern tiefer

00:00:15.000 --> 00:00:18.000
Schnee, so weit man sah.
`),
});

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
  await player.getByRole("button", { name: "Search in audiobook" }).click();
  const search = page.getByRole("dialog", { name: "Search in audiobook" });
  await search
    .getByRole("searchbox", { name: "A line you remember" })
    .fill("hinaus");
  await search.getByRole("button", { name: /Er ging hinaus/ }).click();
  await expect.poll(() => playedSeconds(page)).toBeLessThan(5);
  await expect(
    player.getByRole("button", { name: "Back to where you were" }),
  ).toBeVisible();

  const stored = await openTranscript(page, book.id, "Manage transcript");
  await stored.getByRole("button", { name: "Remove", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Remove the transcript?" })
    .getByRole("button", { name: "Remove", exact: true })
    .click();
  await expect(stored.getByText(/^With a transcript/)).toBeVisible();

  expect(await searchLibrary(page, "waldern tiefer schnee")).toEqual([]);
  await expect(libraryLines(page)).toHaveCount(0);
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
