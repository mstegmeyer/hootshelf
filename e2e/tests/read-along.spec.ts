import type { Locator, Page } from "@playwright/test";
import { importAudiobook } from "../catalogue.ts";
import { expect, setupAdmin, test } from "../fixtures.ts";

// The text glides from line to line, which must not pass for a hand's scrolling.
test.use({ reducedMotion: "no-preference" });

const isDesktop = () => test.info().project.name === "desktop";

const bar = (page: Page) =>
  page.getByRole("region", { name: "Audiobook player" });

/** Where the player's controls are: in the bar, or at phone width in its sheet. */
async function controls(page: Page, title: string) {
  if (isDesktop()) return bar(page);
  await bar(page)
    .getByRole("button", { name: "Show the player controls" })
    .click();
  return page.getByRole("dialog", { name: title });
}

/** One line every `step` milliseconds, each until the next. */
const linesUntil = (end: number, step: number) =>
  Array.from({ length: Math.floor(end / step) }, (_, i) => ({
    start: i * step,
    end: (i + 1) * step,
    text: `Spoken line ${i}`,
  }));

/** An audiobook with lines up to `to`, playing, with its text open. */
async function readAlong(
  page: Page,
  audiobookDir: string,
  files: string[],
  { to, step }: { to?: number; step: number },
) {
  await setupAdmin(page);
  const book = await importAudiobook(page, audiobookDir, "Long Road", files);
  const url = `/api/v1/files/${book.files[0]?.id}/transcript`;
  const { createdAt, tracks } = await (await page.request.get(url)).json();
  const total = tracks.reduce(
    (sum: number, { duration }: { duration: number }) => sum + duration,
    0,
  );
  const saved = await page.request.post(`${url}/lines`, {
    data: {
      createdAt,
      from: 0,
      to: to ?? total,
      lines: linesUntil(to ?? total, step),
    },
  });
  expect(saved.status()).toBe(200);
  await page.goto(`/books/${book.id}`);
  await page.getByRole("button", { name: "Listen", exact: true }).click();
  await page.getByRole("button", { name: "Just looking" }).click();
  const player = await controls(page, book.title);
  await player.getByRole("button", { name: "Transcript", exact: true }).click();
  await expect(line(player, 0)).toBeVisible();
  return player;
}

const line = (player: Locator, index: number) =>
  player.getByRole("button", { name: `Spoken line ${index}`, exact: true });

const back = (player: Locator) =>
  player.getByRole("button", { name: "Back to the current line" });

const pause = (player: Locator) =>
  player.getByRole("button", { name: "Pause", exact: true }).click();

const play = (player: Locator) =>
  player.getByRole("button", { name: "Play", exact: true }).click();

/** The marked line's number and the one that belongs to the audio's place. */
const marked = (page: Page, step: number) =>
  page.evaluate((step) => {
    const shown = document.querySelector("[aria-current=true][data-line]");
    const audio = document.querySelector("audio");
    return {
      marked: Number(shown?.getAttribute("data-line") ?? -1),
      spoken: (audio?.currentTime ?? 0) / (step / 1000),
    };
  }, step);

test("the text follows the audio at any speed and after a jump", async ({
  page,
  audiobookDir,
}) => {
  const step = 1000;
  const player = await readAlong(page, audiobookDir, ["long.mp3"], { step });

  const speeds = page.getByRole("dialog", { name: "Speed" });
  for (const { speed, from } of [
    { speed: "0.75×", from: 4 },
    { speed: "2×", from: 9 },
  ]) {
    await player.getByRole("button", { name: "Speed" }).click();
    if (speed === "2×") {
      await speeds.getByRole("button", { name: speed, exact: true }).click();
    } else {
      const slider = speeds.getByRole("slider", { name: "Speed" });
      for (let step = 0; step < 5; step++) await slider.press("ArrowLeft");
    }
    await page.keyboard.press("Escape");
    await expect(speeds).toBeHidden();
    await expect(player.getByRole("button", { name: "Speed" })).toContainText(
      speed,
    );
    await line(player, from).click();
    // Which line it is by then is up to the machine: at twice the speed one is marked for half a second.
    await expect
      .poll(async () => (await marked(page, step)).marked)
      .toBeGreaterThanOrEqual(from + 2);
    await expect(player.locator("[aria-current=true]")).toBeInViewport();
    const now = await marked(page, step);
    // The player says where it is about four times a second.
    expect(now.spoken).toBeGreaterThanOrEqual(now.marked);
    expect(now.spoken).toBeLessThan(now.marked + 2);
  }

  await line(player, 1).click();
  await expect(line(player, 1)).toHaveAttribute("aria-current", "true");
  await expect(player.locator("[aria-current=true]")).toHaveCount(1);
});

test("scrolling by hand stops the following until it is asked for", async ({
  page,
  audiobookDir,
}) => {
  const player = await readAlong(page, audiobookDir, ["long.mp3"], {
    step: 400,
  });
  await expect(back(player)).toBeHidden();
  // Paused, so that no next line scrolls the text back first.
  await pause(player);

  const last = line(player, 49);
  // As the browser's own search does it, which no key or wheel announces.
  await last.evaluate((element) => element.scrollIntoView());
  await expect(back(player)).toBeVisible();
  await expect(last).toBeInViewport();
  await play(player);
  const { marked: before } = await marked(page, 400);
  await expect
    .poll(async () => (await marked(page, 400)).marked)
    .toBeGreaterThan(before + 1);
  await expect(last).toBeInViewport();

  await back(player).click();
  await expect(back(player)).toBeHidden();
  await expect(player.locator("[aria-current=true]")).toBeInViewport();
  await expect(last).not.toBeInViewport();

  await pause(player);
  await line(player, 0).evaluate(async (element) => {
    const text = element.parentElement;
    if (!text) return;
    for (let top = -1; top !== text.scrollTop; ) {
      top = text.scrollTop;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    for (let step = 0; step < 12; step++) {
      text.scrollBy({ top: 1, behavior: "instant" });
      await new Promise(requestAnimationFrame);
    }
  });
  await expect(back(player)).toBeVisible();

  // Moving to another place asks for it too.
  await last.evaluate((element) => element.scrollIntoView());
  await expect(last).toBeInViewport();
  await player.getByRole("button", { name: /^Back \d+ seconds/ }).click();
  await expect(back(player)).toBeHidden();
  await expect(player.locator("[aria-current=true]")).toBeInViewport();

  if (!isDesktop()) return;
  await line(player, 20).hover();
  await page.mouse.wheel(0, 300);
  await expect(back(player)).toBeVisible();
});

test("Space pauses after a click on a line", async ({ page, audiobookDir }) => {
  test.skip(!isDesktop(), "a phone has none");
  const player = await readAlong(page, audiobookDir, ["long.mp3"], {
    step: 1000,
  });
  await line(player, 3).click();
  await page.keyboard.press("Space");
  await expect(
    player.getByRole("button", { name: "Play", exact: true }),
  ).toBeVisible();
  await expect(line(player, 3)).toBeVisible();

  await player.getByRole("button", { name: "Close the transcript" }).click();
  await page.keyboard.press("Space");
  await expect(
    player.getByRole("button", { name: "Pause", exact: true }),
  ).toBeVisible();
  await expect(line(player, 3)).toBeHidden();
});

test("the text has the chapters of an M4B", async ({ page, audiobookDir }) => {
  const player = await readAlong(page, audiobookDir, ["book.m4b"], {
    step: 500,
  });
  await expect(player.getByRole("heading", { level: 3 })).toHaveText([
    "Opening",
    "Middle Part",
    "Ende",
  ]);
  await line(player, 10).click();
  await expect(line(player, 10)).toHaveAttribute("aria-current", "true");
  await pause(player);
});

test("a line of the second file plays from there", async ({
  page,
  audiobookDir,
}) => {
  const player = await readAlong(
    page,
    audiobookDir,
    ["01 one.mp3", "02 two.mp3"],
    { step: 500 },
  );
  await line(player, 6).click();
  await expect(line(player, 6)).toHaveAttribute("aria-current", "true");
  await pause(player);
  const inSecond = () =>
    page
      .locator("audio")
      .evaluate((audio: HTMLAudioElement) => audio.currentTime);
  // 3 s into the book, of which the first file has about 2.
  await expect.poll(inSecond).toBeGreaterThan(0.8);
  expect(await inSecond()).toBeLessThan(2);
});

test("an unfinished transcript says where it ends", async ({
  page,
  audiobookDir,
}) => {
  const player = await readAlong(page, audiobookDir, ["long.mp3"], {
    to: 3000,
    step: 1000,
  });
  const end = player.getByText("Transcribed up to here");
  await expect(end).toBeAttached();
  await line(player, 2).click();
  await expect(line(player, 2)).toHaveAttribute("aria-current", "true");
  await expect(player.locator("[aria-current=true]")).toHaveCount(0);
  await expect(end).toBeInViewport();
});

test("reading along with the keyboard", async ({ page, audiobookDir }) => {
  test.skip(!isDesktop(), "a phone has none");
  const player = await readAlong(page, audiobookDir, ["long.mp3"], {
    step: 1000,
  });
  await pause(player);
  const button = player.getByRole("button", {
    name: "Transcript",
    exact: true,
  });
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await expect(player.locator("[data-line][tabindex='0']")).toHaveCount(1);

  await player.getByRole("button", { name: "Close the transcript" }).focus();
  // Past the search field and "More".
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(player.locator("[data-line]:focus")).toHaveCount(1);
  const from = await player
    .locator("[data-line]:focus")
    .evaluate((focused: HTMLElement) => Number(focused.dataset.line));
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowUp");
  await expect(line(player, from + 2)).toBeFocused();
  await expect(back(player)).toBeVisible();
  await back(player).press("Enter");
  await expect(line(player, from)).toBeFocused();
  await expect(back(player)).toBeHidden();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");

  await page.keyboard.press("Enter");
  await expect(line(player, from + 2)).toHaveAttribute("aria-current", "true");
  await expect(back(player)).toBeHidden();

  await page.keyboard.press("Escape");
  await expect(line(player, from + 2)).toBeHidden();
  await expect(button).toBeFocused();
  await expect(button).toHaveAttribute("aria-expanded", "false");
});

test("the open text grows with its transcript and goes with it", async ({
  page,
  audiobookDir,
}) => {
  const player = await readAlong(page, audiobookDir, ["long.mp3"], {
    to: 5000,
    step: 1000,
  });
  await pause(player);
  const bookId = new URL(page.url()).pathname.split("/").at(-1);
  const book = await (await page.request.get(`/api/v1/books/${bookId}`)).json();
  const url = `/api/v1/files/${book.files[0].id}/transcript`;
  const { createdAt } = await (await page.request.get(url)).json();
  const more = await page.request.post(`${url}/lines`, {
    data: {
      createdAt,
      from: 5000,
      to: 10_000,
      lines: linesUntil(10_000, 1000).slice(5),
    },
  });
  expect(more.status()).toBe(200);
  // The app looks again when its window comes back to the front.
  const comeBack = () =>
    page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await comeBack();
  await expect(line(player, 9)).toBeAttached();

  expect((await page.request.delete(url)).ok()).toBe(true);
  await comeBack();
  const button = player.getByRole("button", {
    name: "Transcript",
    exact: true,
  });
  await expect(button).toBeHidden();
  await expect(line(player, 0)).toBeHidden();

  const another = await page.request.post(`${url}/lines`, {
    data: { createdAt, from: 0, to: 5000, lines: linesUntil(5000, 1000) },
  });
  expect(another.status()).toBe(200);
  await comeBack();
  await expect(button).toHaveAttribute(
    isDesktop() ? "aria-expanded" : "aria-pressed",
    "false",
  );
});
