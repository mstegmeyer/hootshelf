import { rename, rm } from "node:fs/promises";
import { join } from "node:path";
import type { Locator, Page } from "@playwright/test";
import { createBook, importAudiobook } from "../catalogue.ts";
import {
  admin,
  bookMenu,
  createMember,
  expect,
  openAccountMenu,
  setupAdmin,
  stopClock,
  test,
} from "../fixtures.ts";
import { openPlayer } from "../player-view.ts";
import {
  expectStatus,
  moment,
  notFinished,
  setStatus,
  signIn,
  today,
} from "../reading.ts";
import { toasts } from "../toast.ts";

const twoFiles = ["01 one.mp3", "02 two.mp3"];
const title = "Two Files";

const bar = (page: Page) =>
  page.getByRole("region", { name: "Audiobook player" });

/** Text on show: the bar keeps a hidden copy for the other width. */
const shown = (where: Locator, text: string) =>
  where.getByText(text, { exact: true }).locator("visible=true");

/** The test's files last a second; for the page, each track lasts an hour. */
const lengthen = (page: Page) =>
  page.route("**/files/*/tracks", async (route) => {
    const response = await route.fetch();
    const detail = await response.json();
    const hour = 3_600_000;
    await route.fulfill({
      response,
      json: {
        ...detail,
        duration: detail.tracks.length * hour,
        tracks: detail.tracks.map((track: object) => ({
          ...track,
          duration: hour,
        })),
      },
    });
  });

const controls = (page: Page) => openPlayer(page, title);

async function setUp(page: Page, audiobookDir: string) {
  await setupAdmin(page);
  const book = await importAudiobook(page, audiobookDir, title, twoFiles);
  await page.goto(`/books/${book.id}`);
  return book;
}

/** Presses "Listen" and answers the question, if it shows, with "Just looking". */
async function listen(page: Page) {
  await page
    .getByRole("button", { name: /^(Listen|Continue listening)$/ })
    .click();
  const looking = page.getByRole("button", { name: "Just looking" });
  await expect(bar(page)).toBeVisible();
  if (await looking.isVisible()) await looking.click();
}

test("Listen opens the player bar", async ({ page, audiobookDir }) => {
  await setUp(page, audiobookDir);
  await page.getByRole("button", { name: "Listen", exact: true }).click();
  await expect(bar(page)).toContainText(title);
  await expect(bar(page)).toContainText("Are you listening to this book?");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(shown(bar(page), "One")).toBeVisible();
  await expect(bar(page).getByRole("button", { name: "Pause" })).toBeVisible();
});

test("the page's Listen button pauses and resumes", async ({
  page,
  audiobookDir,
}) => {
  await setUp(page, audiobookDir);
  await listen(page);
  const header = page.getByRole("main");
  await expect(header.getByRole("button", { name: "Pause" })).toBeVisible();
  await header.getByRole("button", { name: "Pause" }).click();
  const resume = header.getByRole("button", {
    name: "Continue listening",
    exact: true,
  });
  await expect(resume).toBeVisible();
  await resume.click();
  await expect(header.getByRole("button", { name: "Pause" })).toBeVisible();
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
  await nav.getByRole("link", { name: "Journal", exact: true }).click();
  await expect(page).toHaveURL(/\/journal/);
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

test("Play works again after a track failed to load", async ({
  page,
  audiobookDir,
}) => {
  await setupAdmin(page);
  const book = await importAudiobook(page, audiobookDir, title, [
    "01 one.mp3",
    "long.mp3",
  ]);
  await page.goto(`/books/${book.id}`);
  await listen(page);
  const player = await controls(page);
  await player.getByRole("button", { name: "Pause" }).click();

  // Out of reach on the server rather than a routed request: WebKit does not
  // let Playwright intercept what an audio element loads.
  const folder = await audiobookFolder(page, audiobookDir, book.id);
  await rename(folder, `${folder}.away`);
  await player.getByRole("button", { name: "Chapters" }).click();
  await page
    .getByRole("dialog", { name: "Chapters" })
    .getByRole("button", { name: /^long/ })
    .click();
  const message = player.getByText(
    "This audiobook cannot be played right now.",
  );
  await expect(message).toBeVisible();
  await rename(`${folder}.away`, folder);

  const seek = player.getByRole("slider", { name: "Position in the book" });
  const start = Number(await seek.getAttribute("aria-valuenow"));
  await player.getByRole("button", { name: "Play", exact: true }).click();
  await expect
    .poll(async () => Number(await seek.getAttribute("aria-valuenow")))
    .toBeGreaterThan(start + 500);
  await expect(message).toBeHidden();
});

test("the seek slider moves ten seconds per arrow key", async ({
  page,
  audiobookDir,
}) => {
  await setupAdmin(page);
  const book = await importAudiobook(page, audiobookDir, title, ["long.mp3"]);
  await page.goto(`/books/${book.id}`);
  await listen(page);
  const player = await controls(page);
  await player.getByRole("button", { name: "Pause" }).click();

  const seek = player.getByRole("slider", { name: "Position in the book" });
  await expect(seek).toBeVisible();
  const before = Number(await seek.getAttribute("aria-valuenow"));
  await seek.press("ArrowRight");
  await expect(seek).toHaveAttribute("aria-valuenow", String(before + 10_000));
});

test("the speed is remembered", async ({ page, audiobookDir }) => {
  await setUp(page, audiobookDir);
  await listen(page);
  let player = await controls(page);
  await player.getByRole("button", { name: "Speed" }).click();
  const speed = page.getByRole("dialog", { name: "Speed" });
  await speed.getByRole("button", { name: "1.5×" }).click();
  await page.keyboard.press("Escape");
  await expect(speed).toBeHidden();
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

test("the speed card says how long the rest takes", async ({
  page,
  audiobookDir,
}) => {
  await lengthen(page);
  await setUp(page, audiobookDir);
  await listen(page);
  const player = await controls(page);
  const button = player.getByRole("button", { name: "Speed" });
  await button.click();
  const card = page.getByRole("dialog", { name: "Speed" });
  const rest = card.getByText(/^The rest takes/);
  const atNormal = await rest.innerText();
  const slider = card.getByRole("slider", { name: "Speed" });
  await expect(card.getByRole("button", { name: "Faster" })).toBeHidden();
  const saved = page.waitForRequest(
    (request) =>
      request.url().endsWith("/account/player-settings") &&
      request.method() === "PATCH",
  );
  await slider.press("End");
  await expect(rest).not.toHaveText(atNormal);
  await expect(card.getByRole("paragraph").first()).toHaveText("2×");
  await saved;
  await slider.press("ArrowLeft");
  await expect(card.getByRole("paragraph").first()).toHaveText("1.95×");

  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
  await expect(button).toBeFocused();
  await expect(button).toHaveAccessibleName("Speed 1.95×");
});

test("a changed setting applies in another session", async ({
  page,
  browser,
  audiobookDir,
}) => {
  await setUp(page, audiobookDir);
  await page.goto("/settings/listening");
  const saved = page.waitForResponse(
    (res) =>
      res.url().endsWith("/account/player-settings") &&
      res.request().method() === "PATCH",
  );
  await page
    .getByRole("group", { name: "Skip back" })
    .getByRole("radio", { name: "45" })
    .check();
  await saved;

  const other = await browser.newContext({
    baseURL: new URL(page.url()).origin,
  });
  const second = await other.newPage();
  await signIn(second.request, admin);
  await second.goto("/settings/listening");
  await expect(
    second
      .getByRole("group", { name: "Skip back" })
      .getByRole("radio", { name: "45" }),
  ).toBeChecked();
  await second.goto("/library");
  await second.getByRole("link", { name: title }).first().click();
  await listen(second);
  await expect(
    (await controls(second)).getByRole("button", { name: "Back 45 seconds" }),
  ).toBeVisible();
  await other.close();
});

/** Stops the page's clock, so that a countdown moves only when the test says. */
async function holdClock(page: Page) {
  await page.clock.install();
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
}

test("the sleep timer pauses the audio", async ({ page, audiobookDir }) => {
  await setUp(page, audiobookDir);
  await listen(page);
  await page.clock.install();
  const player = await controls(page);
  await player.getByRole("button", { name: "Sleep timer" }).click();
  const card = page.getByRole("dialog", { name: "Sleep timer" });
  await card.getByRole("button", { name: "15 minutes", exact: true }).click();
  await expect(card.getByText(/^Stops in/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(player.getByRole("button", { name: /^Stops in/ })).toBeVisible();
  await expect(player.getByRole("button", { name: "Pause" })).toBeVisible();

  await page.clock.fastForward("15:30");
  await expect(
    player.getByRole("button", { name: "Play", exact: true }),
  ).toBeVisible();
  await expect(
    player.getByRole("button", { name: "Sleep timer" }),
  ).toBeVisible();
  await savedPlace(page);
});

test("the sleep timer takes minutes of one's own, also while it runs", async ({
  page,
  audiobookDir,
}) => {
  await setUp(page, audiobookDir);
  await listen(page);
  const player = await controls(page);
  await holdClock(page);
  const card = page.getByRole("dialog", { name: "Sleep timer" });
  await player.getByRole("button", { name: "Sleep timer" }).click();
  await card.getByRole("button", { name: "15 minutes", exact: true }).click();
  await expect(card.getByText("Stops in 15:00")).toBeVisible();
  // The focus stays in the card, whose buttons have changed.
  const more = card.getByRole("button", { name: "5 more minutes" });
  await expect(more).toBeFocused();
  await page.clock.runFor(1000);
  await expect(card.getByText("Stops in 14:59")).toBeVisible();
  await more.click();
  await expect(card.getByText("Stops in 19:59")).toBeVisible();

  await page.keyboard.press("Escape");
  const running = player.getByRole("button", { name: "Stops in 20 min" });
  await expect(running).toContainText("19:59");
  // The focus comes back on a timer, which the held clock keeps waiting.
  await page.clock.runFor(100);
  await expect(running).toBeFocused();
  await running.click();
  await card.getByRole("button", { name: "Turn off" }).click();
  await expect(card).toBeHidden();

  await player.getByRole("button", { name: "Sleep timer" }).click();
  await card.getByLabel("Your own time").click();
  await page.keyboard.type("25");
  await card.getByRole("button", { name: "Start 25 minutes" }).click();
  await expect(card.getByText("Stops in 25:00")).toBeVisible();
  await card.getByRole("button", { name: "Turn off" }).click();
  await player.getByRole("button", { name: "Sleep timer" }).click();
  await expect(card.getByLabel("Your own time")).toHaveValue("25");

  await card.getByRole("button", { name: "End of chapter" }).click();
  await expect(card.getByText("Stops at the end of the chapter")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    player.getByRole("button", { name: "Stops at the end of the chapter" }),
  ).toContainText(/\d+:\d\d/);
});

test("closing removes the bar", async ({ page, audiobookDir }) => {
  await setUp(page, audiobookDir);
  await listen(page);
  const player = await controls(page);
  await player.getByRole("button", { name: "Close the player" }).click();
  await expect(bar(page)).toBeHidden();
});

test("closing the large player leaves the focus on the page", async ({
  page,
  audiobookDir,
}) => {
  await setUp(page, audiobookDir);
  await listen(page);
  const large = await controls(page);
  await large.getByRole("button", { name: "Close the player" }).press("Enter");
  await expect(bar(page)).toBeHidden();
  await expect(page.getByRole("main")).toBeFocused();
});

test("on its side, the large player shows its buttons without scrolling", async ({
  page,
  audiobookDir,
}) => {
  const book = await setUp(page, audiobookDir);
  const long = "A Long Story With a Title That Takes Three Lines on Its Side";
  await page.request.patch(`/api/v1/books/${book.id}`, {
    data: { title: long },
  });
  await page.reload();
  // Unanswered, the question stands under the buttons with two more.
  await page.getByRole("button", { name: "Listen", exact: true }).click();
  await page.setViewportSize({ width: 844, height: 390 });
  const large = await openPlayer(page, long);
  await expect(
    large.getByRole("button", { name: "Just looking" }),
  ).toBeVisible();

  await expect(large.getByRole("button", { name: "Chapters" })).toBeVisible();
  for (const button of await large.getByRole("button").all()) {
    await expect(button).toBeInViewport({ ratio: 1 });
  }
});

test("removing the book closes the player without asking for its files", async ({
  page,
  audiobookDir,
}) => {
  await setUp(page, audiobookDir);
  await listen(page);
  const failed: string[] = [];
  page.on("response", (res) => {
    if (res.status() >= 400) failed.push(`${res.status()} ${res.url()}`);
  });

  await bookMenu(page, "Remove from library…");
  const dialog = page.getByRole("dialog", {
    name: "Remove this book from the library?",
  });
  await dialog.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(toasts(page)).toContainText("Removed 1 book from the library.");
  await expect(bar(page)).toBeHidden();
  await page.waitForLoadState("networkidle");
  expect(failed).toEqual([]);
});

test("removing another book leaves the player alone", async ({
  page,
  audiobookDir,
}) => {
  await setUp(page, audiobookDir);
  const other = await createBook(page, { title: "Emma", copy: {} });
  await listen(page);

  await page.goto(`/books/${other.id}`);
  await bookMenu(page, "Remove from library");
  await expect(toasts(page)).toContainText("Removed “Emma” from the library");
  // A reload restores the bar only if the player was not closed.
  await page.reload();
  await expect(bar(page)).toContainText(title);
});

test("answering that the book is listened to sets the status", async ({
  page,
  audiobookDir,
}) => {
  await setUp(page, audiobookDir);
  await page.getByRole("button", { name: "Listen", exact: true }).click();
  await page.getByRole("button", { name: "Yes, track progress" }).click();
  await expect(bar(page)).toBeVisible();
  await expectStatus(page, "Reading");
});

const reading = (page: Page, bookId: string) =>
  page.request
    .get(`/api/v1/reading/books/${bookId}`)
    .then((res) => res.json())
    .then(
      (body: { current: { status: string; time: number | null } | null }) =>
        body.current,
    );

const savedPlace = (page: Page) =>
  expect
    .poll(async () => {
      const res = await page.request.get("/api/v1/reading/positions");
      return ((await res.json()) as { items: { locator: string }[] }).items[0]
        ?.locator;
    })
    .toBeDefined();

/**
 * Pauses and jumps to the second chapter. In this order, because playing on
 * from there soon reaches the last three seconds, from which a book starts over.
 */
async function pauseAndJumpToTwo(page: Page) {
  const player = await controls(page);
  await player.getByRole("button", { name: "Pause" }).click();
  await player.getByRole("button", { name: "Chapters" }).click();
  await page
    .getByRole("dialog", { name: "Chapters" })
    .getByRole("button", { name: /^Two/ })
    .click();
  await expect(shown(player, "Two")).toBeVisible();
  // It gets the focus back a moment after the list has gone, and would take a
  // key that is meant for what is focused next.
  await expect(player.getByRole("button", { name: "Chapters" })).toBeFocused();
  return player;
}

test("the place is kept", async ({ page, audiobookDir }) => {
  await setUp(page, audiobookDir);
  await listen(page);
  await pauseAndJumpToTwo(page);
  await savedPlace(page);

  await page.reload();
  await page.getByRole("button", { name: "Continue listening" }).click();
  await expect(bar(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "Just looking" })).toBeHidden();
  await expect(shown(bar(page), "Two")).toBeVisible();
});

/** The saved place, once it is `at`. */
const placeSavedAt = (page: Page, at: number) =>
  expect
    .poll(async () => {
      const res = await page.request.get("/api/v1/reading/positions");
      return ((await res.json()) as { items: { locator: string }[] }).items[0]
        ?.locator;
    })
    .toBe(String(at));

test("the bar comes back paused after a reload", async ({
  page,
  audiobookDir,
}) => {
  const book = await setUp(page, audiobookDir);
  await listen(page);
  let player = await pauseAndJumpToTwo(page);
  const slider = (where: Locator) =>
    where.getByRole("slider", { name: "Position in the book" });
  const at = await slider(player).getAttribute("aria-valuenow");
  await placeSavedAt(page, Number(at));

  await page.goto("/library");
  await expect(bar(page)).toContainText(title);
  await expect(
    bar(page).getByRole("button", { name: "Play", exact: true }),
  ).toBeVisible();
  player = await controls(page);
  await expect(shown(player, "Two")).toBeVisible();
  await expect(slider(player)).toHaveAttribute("aria-valuenow", String(at));

  // Coming back is not listening: nothing is logged.
  expect(await reading(page, book.id)).toBeNull();
});

/** Another device of the same person saves its place in the audiobook. */
async function listenElsewhere(page: Page, bookId: string, at: number) {
  const detail = await page.request.get(`/api/v1/books/${bookId}`);
  const { files } = (await detail.json()) as { files: { id: string }[] };
  const res = await page.request.put(
    `/api/v1/reading/positions/${files[0]?.id}`,
    { data: { locator: String(at), fraction: 0.5, reachedAt: Date.now() } },
  );
  expect(res.ok()).toBe(true);
}

const seekSlider = (player: Locator) =>
  player.getByRole("slider", { name: "Position in the book" });

const timeShown = async (player: Locator) =>
  Number(await seekSlider(player).getAttribute("aria-valuenow"));

/**
 * Opens a book of one long chapter and pauses at once. The place is saved, and
 * the page knows it: until then it sends the place once more when it is left.
 */
async function pauseLongBook(page: Page, audiobookDir: string) {
  await setupAdmin(page);
  const book = await importAudiobook(page, audiobookDir, title, ["long.mp3"]);
  await page.goto(`/books/${book.id}`);
  await listen(page);
  const player = await controls(page);
  await expect.poll(() => timeShown(player)).toBeGreaterThan(0);
  const saved = page.waitForResponse(
    (response) =>
      response.request().method() === "PUT" &&
      response.url().includes("/reading/positions/"),
  );
  await player.getByRole("button", { name: "Pause" }).click();
  await (await saved).finished();
  await placeSavedAt(page, await timeShown(player));
  return { book, player };
}

test("a paused player leaves a place saved on another device alone", async ({
  page,
  audiobookDir,
}) => {
  const { book } = await pauseLongBook(page, audiobookDir);
  await listenElsewhere(page, book.id, 15_000);
  const saves: string[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "PUT" &&
      request.url().includes("/reading/positions/")
    ) {
      saves.push(request.url());
    }
  });

  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      value: "hidden",
      configurable: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("pagehide"));
  });
  await page.waitForLoadState("networkidle");
  await placeSavedAt(page, 15_000);

  await page.keyboard.press("Escape");
  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(saves).toEqual([]);
});

test("Play goes on at a newer place from another device", async ({
  page,
  audiobookDir,
}) => {
  const { book, player } = await pauseLongBook(page, audiobookDir);
  const own = (await timeShown(player)) + 10_000;
  await seekSlider(player).press("ArrowRight");
  await placeSavedAt(page, own);

  // Newer, though earlier in the book.
  await listenElsewhere(page, book.id, 5000);
  await player.getByRole("button", { name: "Play", exact: true }).click();
  await expect
    .poll(async () => {
      const time = await timeShown(player);
      return time > 5000 && time < own;
    })
    .toBe(true);
  await expect(player.getByRole("button", { name: "Pause" })).toBeVisible();
});

test("Play does not wait for a server that does not answer", async ({
  page,
  audiobookDir,
}) => {
  const { player } = await pauseLongBook(page, audiobookDir);
  const before = await timeShown(player);
  let asked = false;
  await page.route("**/api/v1/reading/positions/*", (route) => {
    if (route.request().method() !== "GET") return route.continue();
    asked = true;
  });

  await player.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => timeShown(player)).toBeGreaterThan(before);
  expect(asked).toBe(true);
});

test("signing out forgets the open audiobook", async ({
  page,
  audiobookDir,
}) => {
  await setUp(page, audiobookDir);
  const member = await createMember(page);
  await listen(page);
  await pauseAndJumpToTwo(page);
  await page.keyboard.press("Escape");
  await page.goto("/library");
  await expect(bar(page)).toBeVisible();

  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("Email").fill(member.email);
  await page.getByLabel("Password").fill(member.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/today$/);
  const nothingOpen = page.getByRole("heading", { name: "No book is open" });
  await expect(nothingOpen).toBeVisible();
  await expect(bar(page)).toBeHidden();

  await page.reload();
  await expect(nothingOpen).toBeVisible();
  await expect(bar(page)).toBeHidden();
});

test("listening logs progress while reading", async ({
  page,
  audiobookDir,
}) => {
  await setupAdmin(page);
  const book = await importAudiobook(page, audiobookDir, title, twoFiles);
  await setStatus(page.request, book.id, "reading");
  await page.goto(`/books/${book.id}`);
  await listen(page);
  const player = await pauseAndJumpToTwo(page);
  await player.getByRole("button", { name: "Play", exact: true }).click();
  await player.getByRole("button", { name: "Pause" }).click();
  await expect
    .poll(async () => (await reading(page, book.id))?.time ?? 0)
    .toBeGreaterThanOrEqual(2000);

  await page.goto(`/books/${book.id}`);
  await expect(page.getByText(/^0:00:0[2-9] of /)).toBeVisible();
  await expect(page.getByText(/^\d+%$/).first()).toBeVisible();
  await page.goto("/journal");
  await expect(
    page.getByRole("region", { name: "What you listened to" }),
  ).toContainText("so far, you are listening");
});

test("the progress on Today goes along with the player", async ({
  page,
  audiobookDir,
}) => {
  await setupAdmin(page);
  const book = await importAudiobook(page, audiobookDir, title, ["long.mp3"]);
  await setStatus(page.request, book.id, "reading");
  await page.goto("/today");
  const progress = page.getByRole("main").getByText(/^0:00:\d\d of /);
  await expect(progress).toHaveText(/^0:00:00 of /);
  await listen(page);
  const seek = bar(page).getByRole("slider", { name: "Position in the book" });
  await seek.press("ArrowRight");
  await expect(progress).toHaveText(/^0:00:1\d of /);
  await bar(page).getByRole("button", { name: "Pause" }).click();
  await expect(progress).toHaveText(/^0:00:1\d of /);
});

test("going back on Today or in the player goes back in both", async ({
  page,
  audiobookDir,
}) => {
  await setupAdmin(page);
  const book = await importAudiobook(page, audiobookDir, title, ["long.mp3"]);
  await setStatus(page.request, book.id, "reading");
  await page.goto("/today");
  const main = page.getByRole("main");
  const progress = main.getByText(/^0:00:\d\d of /);
  await listen(page);
  const player = bar(page).getByRole("slider", {
    name: "Position in the book",
  });
  await player.press("ArrowRight");
  await expect(progress).toHaveText(/^0:00:1\d of /);
  await bar(page).getByRole("button", { name: "Pause" }).click();

  await main.getByRole("slider").press("Home");
  await expect(progress).toHaveText(/^0:00:00 of /);
  await expect(player).toHaveAttribute("aria-valuenow", "0");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await main.getByRole("button", { name: /Undo/ }).click();
  await expect(progress).toHaveText(/^0:00:1\d of /);
  await expect(player).not.toHaveAttribute("aria-valuenow", "0");

  await player.press("Home");
  await expect(progress).toHaveText(/^0:00:00 of /);
  await expect
    .poll(async () => {
      const res = await page.request.get(`/api/v1/reading/books/${book.id}`);
      const { entries } = (await res.json()).current;
      return entries.map((entry: { time: number }) => entry.time);
    })
    .toEqual([0]);
});

test("the Reading page resumes the audiobook", async ({
  page,
  audiobookDir,
}) => {
  await setupAdmin(page);
  const book = await importAudiobook(page, audiobookDir, title, twoFiles);
  await setStatus(page.request, book.id, "reading");
  await page.goto("/today");
  const card = page
    .getByRole("region", { name: "Books you are reading" })
    .filter({ has: page.getByRole("heading", { name: title }) });
  await expect(
    card.getByRole("button", { name: "Update progress" }).first(),
  ).toBeVisible();
  await card.getByRole("button", { name: "Listen", exact: true }).click();
  await expect(page.getByRole("button", { name: "Just looking" })).toBeHidden();
  await expect(bar(page)).toContainText(title);
  await pauseAndJumpToTwo(page);
  await savedPlace(page);

  await page.reload();
  await card.getByRole("button", { name: "Continue listening" }).click();
  await expect(shown(bar(page), "Two")).toBeVisible();
});

test("just looking logs nothing", async ({ page, audiobookDir }) => {
  await setupAdmin(page);
  const book = await importAudiobook(page, audiobookDir, title, twoFiles);
  await setStatus(page.request, book.id, "want");
  await page.goto(`/books/${book.id}`);
  await listen(page);
  await pauseAndJumpToTwo(page);
  await savedPlace(page);

  expect((await reading(page, book.id))?.time).toBeNull();
  await page.goto(`/books/${book.id}`);
  await expect(page.getByText(/^0:00:0\d of /)).toBeHidden();
});

test("the end offers to finish", async ({ page, audiobookDir }) => {
  const now = await stopClock(page);
  await setupAdmin(page);
  const book = await importAudiobook(page, audiobookDir, title, twoFiles);
  await setStatus(page.request, book.id, "reading", today(now));
  await page.goto(`/books/${book.id}`);
  await listen(page);
  const player = await pauseAndJumpToTwo(page);
  await player
    .getByRole("slider", { name: "Position in the book" })
    .press("End");
  await expect(shown(player, "You reached the end.")).toBeVisible();
  await player.getByRole("button", { name: `Finish ${title}` }).click();
  await expect(moment(page, title)).toBeVisible();
  await expect
    .poll(async () => (await reading(page, book.id))?.status)
    .toBe("read");
  const finished = await page.request
    .get(`/api/v1/reading/books/${book.id}`)
    .then((res) => res.json());
  expect(finished.current.endedOn).toBe(today(now));

  await notFinished(page, title);
  await expect
    .poll(async () => (await reading(page, book.id))?.status)
    .toBe("reading");
});

async function audiobookFolder(
  page: Page,
  audiobookDir: string,
  bookId: string,
) {
  const folder = await page.request
    .get(`/api/v1/books/${bookId}`)
    .then((res) => res.json())
    .then(
      (detail: { files: { format: string; path: string }[] }) =>
        detail.files.find((file) => file.format === "audio")?.path ?? "",
    );
  expect(folder).not.toBe("");
  return join(audiobookDir, folder);
}

async function deleteAudiobookFolder(
  page: Page,
  audiobookDir: string,
  bookId: string,
) {
  const folder = await audiobookFolder(page, audiobookDir, bookId);
  await rm(folder, { recursive: true, force: true });
}

test("missing audiobook on Reading shows a toast and no player bar", async ({
  page,
  audiobookDir,
}) => {
  await setupAdmin(page);
  const member = await createMember(page);
  const book = await importAudiobook(page, audiobookDir, title, twoFiles);
  await setStatus(page.request, book.id, "reading");
  await deleteAudiobookFolder(page, audiobookDir, book.id);

  await page.goto("/today");
  const card = page
    .getByRole("region", { name: "Books you are reading" })
    .filter({ has: page.getByRole("heading", { name: title }) });
  await card.getByRole("button", { name: "Listen", exact: true }).click();
  await expect(toasts(page)).toContainText(
    "The files of this audiobook are missing on the server.",
  );
  await expect(toasts(page)).toContainText(
    "Add the audiobook again from its book page.",
  );
  await expect(bar(page)).toBeHidden();
  await toasts(page).getByRole("button", { name: "Open", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/books/${book.id}$`));

  await page.goto("/library");
  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("Email").fill(member.email);
  await page.getByLabel("Password").fill(member.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/today$/);

  await setStatus(page.request, book.id, "reading");
  await page.goto("/today");
  await card.getByRole("button", { name: "Listen", exact: true }).click();
  await expect(toasts(page)).toContainText(
    "The files of this audiobook are missing on the server.",
  );
  await expect(toasts(page)).not.toContainText(
    "Add the audiobook again from its book page.",
  );
  await expect(
    toasts(page).getByRole("button", { name: "Open", exact: true }),
  ).toBeHidden();
  await expect(bar(page)).toBeHidden();
});

test("a reload forgets a missing audiobook instead of showing the bar", async ({
  page,
  audiobookDir,
}) => {
  const book = await setUp(page, audiobookDir);
  await listen(page);
  await expect(bar(page)).toContainText(title);
  await deleteAudiobookFolder(page, audiobookDir, book.id);

  await page.goto("/library");
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("player.open")))
    .toBeNull();
  await expect(bar(page)).toBeHidden();
});

test("an expired session during playback leads to sign-in at the next save", async ({
  page,
  audiobookDir,
}) => {
  await setUp(page, audiobookDir);
  await page.clock.install();
  await listen(page);

  const res = await page.request.delete("/api/v1/session");
  expect(res.ok()).toBe(true);

  await page.clock.fastForward("00:31");
  await expect(page).toHaveURL(/\/login(\?|$)/);
  await expect(bar(page)).toBeHidden();
});

test("a lost connection while saving does not interrupt listening", async ({
  page,
  audiobookDir,
}) => {
  const book = await setUp(page, audiobookDir);
  await listen(page);

  let aborted = false;
  await page.route("**/api/v1/reading/positions/*", async (route) => {
    aborted = true;
    await route.abort("failed");
  });

  const player = await controls(page);
  await player.getByRole("button", { name: "Chapters" }).click();
  await page
    .getByRole("dialog", { name: "Chapters" })
    .getByRole("button", { name: /^Two/ })
    .click();
  await expect(shown(player, "Two")).toBeVisible();
  await expect.poll(() => aborted).toBe(true);

  await expect(page).toHaveURL(new RegExp(`/books/${book.id}$`));
  await expect(player).toBeVisible();
  await expect(player.getByRole("button", { name: "Pause" })).toBeVisible();
});

const isPhone = () => test.info().project.name === "phone";

const sound = (page: Page) =>
  page.locator("audio").evaluate((audio: HTMLAudioElement) => ({
    at: audio.currentTime,
    paused: audio.paused,
  }));

test("the bar keeps its few controls", async ({ page, audiobookDir }) => {
  await setUp(page, audiobookDir);
  await listen(page);
  await expect(
    bar(page).getByRole("button").locator("visible=true"),
  ).toHaveText(
    isPhone() ? [/Two Files/, ""] : [/Two Files/, /15/, "", /30/, "1×", "", ""],
  );
  await expect(bar(page).getByRole("slider")).toHaveCount(1);
});

test("the sound goes on while the player grows and shrinks", async ({
  page,
  audiobookDir,
}) => {
  await setupAdmin(page);
  const book = await importAudiobook(page, audiobookDir, title, ["long.mp3"]);
  await page.goto(`/books/${book.id}`);
  await listen(page);
  await expect.poll(async () => (await sound(page)).at).toBeGreaterThan(0);
  await page.locator("audio").evaluate((audio: HTMLAudioElement) => {
    audio.addEventListener("pause", () => {
      audio.dataset.paused = "true";
    });
  });
  const before = (await sound(page)).at;

  const large = await controls(page);
  await expect.poll(async () => (await sound(page)).at).toBeGreaterThan(before);
  const inside = (await sound(page)).at;
  await large.getByRole("button", { name: "Back to the page" }).click();
  await expect(large).toBeHidden();
  await expect.poll(async () => (await sound(page)).at).toBeGreaterThan(inside);
  await expect(page.locator("audio")).not.toHaveAttribute("data-paused");
});

test("the large player is a dialog that Back closes", async ({
  page,
  audiobookDir,
}) => {
  await setUp(page, audiobookDir);
  await page.goto("/library");
  await page.getByRole("link", { name: title }).first().click();
  await listen(page);
  const url = page.url();
  const cover = bar(page).getByRole("button", {
    name: "Show the player controls",
  });

  const large = await controls(page);
  await expect(large).toBeFocused();
  await page.keyboard.press("Space");
  await expect(
    large.getByRole("button", { name: "Play", exact: true }),
  ).toBeVisible();
  await page.goBack();
  await expect(large).toBeHidden();
  await expect(page).toHaveURL(url);
  await expect(cover).toBeFocused();

  await cover.click();
  await page.keyboard.press("Escape");
  await expect(large).toBeHidden();
  await expect(cover).toBeFocused();
  // Closing took the player's entry out again.
  await page.goBack();
  await expect(page).toHaveURL(/\/library/);
});

test("a book opened from the player leaves no dead entry", async ({
  page,
  audiobookDir,
}) => {
  const book = await setUp(page, audiobookDir);
  await listen(page);
  await page.goto("/library");
  const large = await controls(page);
  await large.getByRole("link", { name: title }).click();
  await expect(page).toHaveURL(new RegExp(`/books/${book.id}`));
  await expect(large).toBeHidden();
  await page.goBack();
  await expect(page).toHaveURL(/\/library/);
  await expect(large).toBeHidden();
});

test("a reload with the large player open shows the page with the bar", async ({
  page,
  audiobookDir,
}) => {
  await setUp(page, audiobookDir);
  await listen(page);
  await page.goto("/library");
  await page.getByRole("link", { name: title }).first().click();
  await controls(page);
  await page.reload();
  await expect(bar(page)).toBeVisible();
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.goBack();
  await expect(page).toHaveURL(/\/library/);
});

test("a note for a bookmark is written where the bookmark was set", async ({
  page,
  audiobookDir,
}) => {
  await setUp(page, audiobookDir);
  await listen(page);
  const large = await controls(page);
  await large.getByRole("button", { name: "Pause" }).click();
  await large.getByRole("button", { name: "Bookmark this moment" }).click();
  await expect(large.getByRole("status")).toHaveText(/^Saved at 0:00/);
  await expect(
    large.getByRole("button", { name: /^Saved at 0:00.*\. Remove bookmark$/ }),
  ).toBeVisible();
  await large.getByRole("button", { name: "Add a note" }).click();
  const field = large.getByRole("textbox", { name: "Your note" });
  await expect(field).toBeFocused();
  await field.fill("The swallow");
  await field.press("ControlOrMeta+Enter");
  await expect(field).toBeHidden();
  await expect(large).toBeVisible();
  await large.getByRole("button", { name: "Chapters" }).click();
  const list = page.getByRole("dialog", { name: "Chapters" });
  await list.getByRole("button", { name: "Bookmarks" }).click();
  await expect(list.getByText("The swallow")).toBeVisible();
  await list.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Edit note" }).click();
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("The swallow");
  await field.press("Escape");
  await expect(large).toBeVisible();
  await expect(field).toBeHidden();
});

/** Opens the large player with the note field of a new bookmark. */
async function writeNote(page: Page, audiobookDir: string) {
  await setUp(page, audiobookDir);
  await listen(page);
  const large = await controls(page);
  await large.getByRole("button", { name: "Pause" }).click();
  await large.getByRole("button", { name: "Bookmark this moment" }).click();
  await large.getByRole("button", { name: "Add a note" }).click();
  return { large, field: large.getByRole("textbox", { name: "Your note" }) };
}

test("a refused note stays in its field with the reason", async ({
  page,
  audiobookDir,
}) => {
  const { large, field } = await writeNote(page, audiobookDir);
  await page.route("**/api/v1/marks/*", (route) =>
    route.request().method() === "PUT"
      ? route.fulfill({ status: 500, json: { error: { code: "internal" } } })
      : route.fallback(),
  );
  await field.fill("Keep me");
  await field.press("ControlOrMeta+Enter");
  await expect(large.getByRole("alert")).toBeVisible();
  await expect(field).toHaveValue("Keep me");
});

test("going back saves the note being typed and leaves its field closed", async ({
  page,
  audiobookDir,
}) => {
  const { large, field } = await writeNote(page, audiobookDir);
  await field.fill("On the way out");
  await page.goBack();
  await expect(large).toBeHidden();
  await controls(page);
  await expect(large.getByRole("button", { name: "Chapters" })).toBeVisible();
  await expect(field).toBeHidden();
  await large.getByRole("button", { name: "Chapters" }).click();
  const list = page.getByRole("dialog", { name: "Chapters" });
  await list.getByRole("button", { name: "Bookmarks" }).click();
  await expect(list.getByText("On the way out")).toBeVisible();
});

test("the page behind the large player does not scroll", async ({
  page,
  audiobookDir,
}) => {
  await setUp(page, audiobookDir);
  await listen(page);
  await controls(page);
  await expect(page.locator("body")).toHaveCSS("overflow", "hidden");
});

test("a message stands at the bottom of the large player only while nothing is over it", async ({
  page,
  audiobookDir,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setUp(page, audiobookDir);
  await listen(page);
  const large = await controls(page);
  const messages = toasts(page).getByRole("list");
  await expect(messages).toHaveCSS("align-items", /end$/);
  await large.getByRole("button", { name: "Chapters" }).click();
  await expect(page.getByRole("dialog", { name: "Chapters" })).toBeVisible();
  await expect(messages).toHaveCSS("align-items", /start$/);
});

test("Forward after closing the audiobook does not open the large player later", async ({
  page,
  audiobookDir,
}) => {
  await setUp(page, audiobookDir);
  await listen(page);
  const large = await controls(page);
  await large.getByRole("button", { name: "Close the player" }).click();
  await expect(bar(page)).toBeHidden();
  await expect
    .poll(() => page.evaluate(() => history.state?.player === true))
    .toBe(false);
  await page.goForward();
  await expect
    .poll(() => page.evaluate(() => history.state?.player === true))
    .toBe(false);
  await listen(page);
  await expect(bar(page)).toBeVisible();
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("Play is in sight on a phone held sideways", async ({
  page,
  audiobookDir,
}) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await setUp(page, audiobookDir);
  await listen(page);
  const large = await controls(page);
  await expect(
    large.getByRole("button", { name: /^(Play|Pause)$/ }),
  ).toBeInViewport({ ratio: 1 });
});

test("back, on and close can be hit with a finger on a wide screen", async ({
  page,
  audiobookDir,
}) => {
  test.skip(!isPhone(), "Only a touch screen.");
  await page.setViewportSize({ width: 1024, height: 768 });
  await setUp(page, audiobookDir);
  await listen(page);
  const sizes = async (where: Locator) => {
    for (const name of [
      /^Back \d+ seconds/,
      /^Forward \d+ seconds/,
      "Close the player",
    ]) {
      const box = await where.getByRole("button", { name }).boundingBox();
      expect(box?.width, String(name)).toBeGreaterThanOrEqual(44);
      expect(box?.height, String(name)).toBeGreaterThanOrEqual(44);
    }
  };
  await sizes(bar(page));
  await sizes(await controls(page));
});

test("the large player fits a phone in both views", async ({
  page,
  audiobookDir,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setUp(page, audiobookDir);
  await listen(page);
  const large = await controls(page);
  const fits = () =>
    expect
      .poll(() =>
        page.evaluate(() => {
          const player = document.querySelector("[data-player-full]");
          return player ? player.scrollWidth - player.clientWidth : null;
        }),
      )
      .toBe(0);
  await fits();
  await large.getByRole("button", { name: "Transcript", exact: true }).click();
  await expect(large.getByRole("button", { name: "Pause" })).toBeVisible();
  await expect(large.getByRole("button", { name: "Chapters" })).toBeHidden();
  await fits();
});
