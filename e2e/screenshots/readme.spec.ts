import { join } from "node:path";
import {
  type APIRequestContext,
  test as base,
  devices,
  expect,
  type Page,
} from "@playwright/test";
import sharp from "sharp";
import {
  contentsRow,
  rowAction,
  startInstance,
  stopInstance,
} from "../fixtures.ts";
import { openTranscriptView } from "../player-view.ts";
import { signIn } from "../reading.ts";

// Retakes the web app's screenshots in the README and the wiki:
// `pnpm screenshots`. It starts a server with the demo household and writes
// the pictures to wiki/images. The demo looks the covers up in the
// catalogues, so it needs the network.

const mara = { email: "mara@example.com", password: "hootshelf" };

/** The book looked up in the "Find or add" picture; not in the library. */
const lookedUp = { isbn: "9780765326355", title: "The Way of Kings" };

/** Invented audiobooks, as if they were waiting in the import folder. */
const waiting = [
  {
    key: "A Winter Almanac [B0164KQ7XZ]/",
    title: "A Winter Almanac",
    subtitle: "Twelve Stories",
    authors: ["Jonas Reed", "Clara Voss"],
    minutes: 458,
    megabytes: 412,
    colour: "#3f5a85",
  },
  {
    key: "Ada Author/Quiet Rooms/",
    title: "Quiet Rooms",
    authors: ["Ada Author"],
    files: 24,
    minutes: 552,
    megabytes: 298,
    colour: "#9c6644",
    inLibrary: true,
  },
  ...["The Lantern Keeper", "The Salt Road", "The Tide Clock"].map(
    (title, index) => ({
      key: `${title} [B01${index}4KQ7XZ]/`,
      title,
      authors: ["Ida Marlow"],
      series: { name: "Harbour Lights", position: index + 1 },
      minutes: [694, 765, 651][index] ?? 0,
      megabytes: [655, 701, 612][index] ?? 0,
      colour: ["#1f6f54", "#7d4e50", "#545b70"][index] ?? "",
    }),
  ),
];

const plainCover = (colour: string) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 60"><rect width="40" height="60" fill="${colour}"/><path d="M5 16h30M5 22h18" stroke="#fff" stroke-width="3"/><circle cx="20" cy="40" r="8" fill="#fff" opacity=".3"/></svg>`,
  )}`;

/** Answers the import page with `waiting`, which no real files are needed for. */
async function fillImportList(page: Page) {
  const items = waiting.map((book) => {
    const inLibrary = "inLibrary" in book;
    return {
      key: book.key,
      files: "files" in book ? book.files : 1,
      size: book.megabytes * 1_000_000,
      duration: book.minutes * 60_000,
      book: {
        title: book.title,
        subtitle: "subtitle" in book ? book.subtitle : null,
        authors: book.authors,
        narrators: [],
        publishedYear: null,
        description: null,
        genreId: null,
        language: "en",
        series: "series" in book ? book.series : null,
      },
      coverUrl: plainCover(book.colour),
      gaps: [],
      matches: inLibrary ? [{ book: { id: "quiet", title: book.title } }] : [],
      proposal: inLibrary ? "attach" : "new",
      bookId: inLibrary ? "quiet" : null,
      problem: null,
    };
  });
  await page.route("**/api/v1/uploads/import-audiobooks?*", (route) =>
    route.fulfill({ json: { items, nextCursor: null } }),
  );
}

const out = join(import.meta.dirname, "../../wiki/images");

const test = base.extend<{ instance: { url: string } }>({
  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads fixture dependencies from this pattern
  instance: async ({}, use) => {
    const { url, server, dataDir } = await startInstance({}, { DEMO: "on" });
    await use({ url });
    await stopInstance(server, dataDir);
  },
  baseURL: async ({ instance }, use) => use(instance.url),
});

type Listed = { id: string; title: string; coverUrl: string | null };

async function books(request: APIRequestContext, q = ""): Promise<Listed[]> {
  const res = await request.get(`/api/v1/books?limit=100&q=${q}`);
  expect(res.ok()).toBe(true);
  return (await res.json()).items;
}

async function bookId(request: APIRequestContext, title: string) {
  const found = (await books(request, encodeURIComponent(title))).find(
    (book) => book.title === title,
  );
  if (!found) throw new Error(`The demo has no book "${title}"`);
  return found.id;
}

/**
 * The demo adds its covers after it starts. Waits until every book has one,
 * or until no more arrive for a while.
 */
async function waitForCovers(request: APIRequestContext) {
  let covered = -1;
  let unchanged = 0;
  for (let attempt = 0; attempt < 80 && unchanged < 8; attempt++) {
    const listed = await books(request);
    const now = listed.filter((book) => book.coverUrl).length;
    if (now === listed.length) return;
    unchanged = now === covered ? unchanged + 1 : 0;
    covered = now;
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  console.warn("Some demo books have no cover");
}

/** Saves what the page shows, `width` pixels wide. */
async function shoot(page: Page, name: string, width: number) {
  await page.waitForLoadState("networkidle");
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  // The covers in view have to be there before the picture is taken.
  await page.waitForFunction(() =>
    [...document.images]
      .filter((image) => {
        const box = image.getBoundingClientRect();
        return box.top < innerHeight && box.bottom > 0;
      })
      .every((image) => image.complete && image.naturalWidth > 0),
  );
  const picture = await page.screenshot({ animations: "disabled" });
  await sharp(picture)
    .resize({ width })
    .webp({ quality: 86 })
    .toFile(join(out, `${name}.webp`));
}

test("the README's screenshots", async ({ page, browser, baseURL }) => {
  const request = page.request;
  await signIn(request, mara);
  await waitForCovers(request);
  const dune = await bookId(request, "Dune");

  await page.goto("/library");
  await shoot(page, "library", 2048);
  await page.goto(`/books/${dune}`);
  await shoot(page, "book", 1400);
  // Last year, because this one has little in it until spring.
  await page.goto(`/journal?year=${new Date().getFullYear() - 1}`);
  await shoot(page, "statistics", 1400);
  await page.goto("/today");
  await shoot(page, "reading", 1400);
  await page.goto("/people");
  await shoot(page, "loans", 1400);

  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/library");
  await shoot(page, "library-dark", 2048);
  await page.emulateMedia({ colorScheme: "light" });

  await page.goto(`/books/${await bookId(request, "Aesop's Fables")}`);
  await page
    .getByRole("button", { name: /^(Listen|Continue listening)$/ })
    .first()
    .click();
  const player = page.getByRole("region", { name: "Audiobook player" });
  await player.getByRole("button", { name: /^Pause/ }).waitFor();
  await shoot(page, "player", 1400);
  await player.getByRole("button", { name: /^Pause/ }).click();
  await player.getByRole("button", { name: "Close the player" }).click();
  await player.waitFor({ state: "hidden" });

  const allSeries = await request.get("/api/v1/series");
  const { items } = (await allSeries.json()) as {
    items: { id: string; name: string }[];
  };
  const duneSeries = items.find((s) => s.name === "Dune");
  if (!duneSeries) throw new Error("The demo has no Dune series.");
  await page.goto(`/library?series=${duneSeries.id}`);
  await page.getByText("Dune Messiah").first().waitFor();
  await shoot(page, "series", 1400);

  const phone = await browser.newContext({
    ...devices["iPhone 17"],
    baseURL,
    locale: "en-US",
  });
  await signIn(phone.request, mara);
  const mobile = await phone.newPage();
  const dialog = mobile.getByRole("dialog", { name: "Find or add" });
  // Open Library sometimes times out; a second lookup usually answers.
  for (let attempt = 1; ; attempt++) {
    await mobile.goto(`/library?add=true&lookupIsbn="${lookedUp.isbn}"`);
    try {
      await dialog.getByText(lookedUp.title).waitFor({ timeout: 30_000 });
      break;
    } catch (error) {
      if (attempt === 3) throw error;
    }
  }
  await dialog.getByText(lookedUp.title).click();
  await dialog.getByRole("button", { name: "Add to your library" }).waitFor();
  // Without the focus ring on the field.
  await mobile.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
  await shoot(mobile, "phone-add", 660);
  await phone.close();
});

test("the wiki's screenshots of transcripts", async ({ page }) => {
  const request = page.request;
  await signIn(request, mara);
  await waitForCovers(request);

  // Aesop's Fables has a transcript already.
  const untranscribed = await bookId(request, "Fairy Tales and Stories");
  await page.goto(`/books/${untranscribed}`);
  await rowAction(page, contentsRow(page, "Audiobook"), "Add a transcript");
  const dialog = page.getByRole("dialog", { name: "Transcript" });
  await dialog.getByRole("button", { name: "Make a transcript" }).waitFor();
  await shoot(page, "transcript", 1400);

  await page.goto("/library?q=kite");
  await page
    .getByRole("region", { name: "In audiobooks" })
    .getByRole("listitem")
    .first()
    .waitFor();
  await shoot(page, "library-lines", 1400);

  await page.goto(`/books/${await bookId(request, "Aesop's Fables")}`);
  await page
    .getByRole("button", { name: /^(Listen|Continue listening)$/ })
    .first()
    .click();
  const player = await openTranscriptView(page, "Aesop's Fables");
  await player.locator("[aria-current=true][data-line]").waitFor();
  await shoot(page, "read-along", 1400);
});

test("the wiki's screenshots of covers, reading and wishlists", async ({
  page,
  browser,
  baseURL,
}) => {
  const request = page.request;
  await signIn(request, mara);
  await waitForCovers(request);

  await page.goto(`/books/${await bookId(request, "Dune")}`);
  await page.getByRole("button", { name: "Choose cover" }).click();
  const picker = page.getByRole("dialog", { name: "Choose cover" });
  await picker
    .getByRole("region", { name: "Other editions" })
    .getByRole("button")
    .first()
    .waitFor({ timeout: 60_000 });
  await shoot(page, "choose-cover", 1400);

  await page.goto(`/books/${await bookId(request, "Pride and Prejudice")}`);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Contents" }).click();
  await page
    .getByRole("dialog", { name: "Contents" })
    .getByRole("button", { name: "CHAPTER I.", exact: true })
    .first()
    .click();
  await page
    .getByTestId("reader-progress")
    .getByText(/^Page [2-9] of/)
    .waitFor();
  await shoot(page, "reader", 1400);

  const link = await request.post("/api/v1/reading/wishlist-link", {
    data: {},
  });
  const { token } = await link.json();
  const friend = await browser.newContext({
    ...devices["Desktop Chrome"],
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 2,
    baseURL,
    locale: "en-US",
  });
  const wishlist = await friend.newPage();
  await wishlist.goto(`/wish/${token}`);
  await wishlist
    .getByRole("button", { name: "I’ll get this one: Project Hail Mary" })
    .click();
  await wishlist
    .getByText("You’re getting this one")
    .filter({ visible: true })
    .waitFor();
  await shoot(wishlist, "wishlist", 1400);
  await friend.close();
});

// The demo's admin cannot change these settings, so this takes its own server.
test("the wiki's screenshots of an admin's settings", async ({ browser }) => {
  const { url, server, dataDir } = await startInstance({});
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 2,
    baseURL: url,
    locale: "en-US",
  });
  const page = await context.newPage();
  const created = await context.request.post("/api/v1/setup", {
    data: { ...mara, name: "Mara" },
  });
  expect(created.ok()).toBe(true);

  await page.goto("/settings/files");
  await page
    .getByRole("radio", { name: "Author / Title", exact: true })
    .waitFor();
  await shoot(page, "files-and-folders", 1400);

  await fillImportList(page);
  await page.goto("/settings/import-audiobooks");
  await page
    .getByRole("region", { name: /ready\.$/ })
    .getByRole("button", { name: "Show the list" })
    .click();
  await page.getByText("The Tide Clock", { exact: true }).waitFor();
  await shoot(page, "import-audiobooks", 1400);

  await context.close();
  await stopInstance(server, dataDir);
});
