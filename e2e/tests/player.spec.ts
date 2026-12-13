import type { Locator, Page } from "@playwright/test";
import { importAudiobook } from "../catalogue.ts";
import { expect, setupAdmin, test } from "../fixtures.ts";

const twoFiles = ["01 one.mp3", "02 two.mp3"];
const title = "Two Files";

const bar = (page: Page) =>
  page.getByRole("region", { name: "Audiobook player" });

/** Text on show: the bar keeps a hidden copy for the other width. */
const shown = (where: Locator, text: string) =>
  where.getByText(text, { exact: true }).locator("visible=true");

/** Where the controls are: in the bar, or at phone width in its sheet. */
async function controls(page: Page) {
  if (test.info().project.name === "desktop") return bar(page);
  const sheet = page.getByRole("dialog", { name: title });
  if (!(await sheet.isVisible())) {
    await bar(page)
      .getByRole("button", { name: "Show the player controls" })
      .click();
  }
  return sheet;
}

async function setUp(page: Page, audiobookDir: string) {
  await setupAdmin(page);
  const book = await importAudiobook(page, audiobookDir, title, twoFiles);
  await page.goto(`/books/${book.id}`);
  return book;
}

/** Presses "Listen" and answers the question, if it comes, with "Just looking". */
async function listen(page: Page) {
  await page
    .getByRole("region", { name: "Audiobook" })
    .getByRole("button", { name: /^(Listen|Continue listening)$/ })
    .click();
  const looking = page.getByRole("button", { name: "Just looking" });
  await expect(bar(page).or(looking)).toBeVisible();
  if (await looking.isVisible()) await looking.click();
  await expect(bar(page)).toBeVisible();
}

test("Listen opens the player bar", async ({ page, audiobookDir }) => {
  await setUp(page, audiobookDir);
  await page
    .getByRole("region", { name: "Audiobook" })
    .getByRole("button", { name: "Listen", exact: true })
    .click();
  const question = page.getByRole("dialog");
  await expect(
    question.getByRole("button", { name: "Start listening" }),
  ).toBeVisible();
  await question.getByRole("button", { name: "Just looking" }).click();

  await expect(bar(page)).toContainText(title);
  await expect(shown(bar(page), "One")).toBeVisible();
  await expect(bar(page).getByRole("button", { name: "Pause" })).toBeVisible();
});

test("the bar stays while moving between pages", async ({
  page,
  audiobookDir,
}) => {
  await setUp(page, audiobookDir);
  await listen(page);
  const nav = page.getByRole("navigation", { name: "Main" });
  await nav.getByRole("link", { name: "Library", exact: true }).click();
  await expect(page).toHaveURL(/\/library/);
  await expect(shown(bar(page), "One")).toBeVisible();
  await nav.getByRole("link", { name: "Statistics", exact: true }).click();
  await expect(page).toHaveURL(/\/statistics/);
  await expect(shown(bar(page), "One")).toBeVisible();
});

test("chapters", async ({ page, audiobookDir }) => {
  await setUp(page, audiobookDir);
  await listen(page);
  const player = await controls(page);
  await player.getByRole("button", { name: "Chapters" }).click();
  await page
    .getByRole("dialog", { name: "Chapters" })
    .getByRole("button", { name: /^Two/ })
    .click();
  await expect(shown(player, "Two")).toBeVisible();
  await player.getByRole("button", { name: "Back 15 seconds" }).click();
  await expect(shown(player, "One")).toBeVisible();
});

test("the speed is remembered", async ({ page, audiobookDir }) => {
  await setUp(page, audiobookDir);
  await listen(page);
  let player = await controls(page);
  await player.getByRole("button", { name: "Speed" }).click();
  await page.getByRole("menuitemradio", { name: "1.5×" }).click();
  await expect(player.getByRole("button", { name: "Speed" })).toContainText(
    "1.5×",
  );

  await page.reload();
  await listen(page);
  player = await controls(page);
  await expect(player.getByRole("button", { name: "Speed" })).toContainText(
    "1.5×",
  );
});

test("closing removes the bar", async ({ page, audiobookDir }) => {
  await setUp(page, audiobookDir);
  await listen(page);
  const player = await controls(page);
  await player.getByRole("button", { name: "Close the player" }).click();
  await expect(bar(page)).toBeHidden();
});

test("Start listening sets the status", async ({ page, audiobookDir }) => {
  await setUp(page, audiobookDir);
  await page
    .getByRole("region", { name: "Audiobook" })
    .getByRole("button", { name: "Listen", exact: true })
    .click();
  await page.getByRole("button", { name: "Start listening" }).click();
  await expect(bar(page)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Reading", pressed: true }),
  ).toBeVisible();
});
