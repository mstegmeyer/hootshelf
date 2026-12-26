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
import { signIn } from "../reading.ts";

// Retakes the web app's screenshots in the README and the wiki:
// `pnpm screenshots`. It starts a server with the demo household and writes
// the pictures to wiki/images. The demo looks the covers up in the
// catalogues, so it needs the network.

const mara = { email: "mara@example.com", password: "hootshelf" };

/** The book looked up in the "Add a book" picture; not in the library. */
const lookedUp = { isbn: "9780765326355", title: "The Way of Kings" };

/** Added to put Dune into a series of two. */
const sequel = {
  isbn: "9780593098233",
  title: "Dune Messiah",
  authors: ["Frank Herbert"],
};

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

/** The lookup's cover for the ISBN; Open Library sometimes needs a second try. */
async function coverOf(request: APIRequestContext, isbn: string) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await request.get(`/api/v1/metadata/isbn/${isbn}`);
    const found = res.ok() ? await res.json() : null;
    if (found?.coverUrl) {
      return { coverUrl: found.coverUrl, sources: found.sources };
    }
    await new Promise((resolve) => setTimeout(resolve, 2500));
  }
  console.warn(`No cover found for ${isbn}`);
  return {};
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
  await page.goto("/statistics");
  await shoot(page, "statistics", 1400);
  await page.goto("/reading");
  await shoot(page, "reading", 1400);
  await page.goto("/loans");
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

  const edited = await request.patch(`/api/v1/books/${dune}`, {
    data: { seriesName: "Dune", seriesPosition: 1 },
  });
  expect(edited.ok()).toBe(true);
  const added = await request.post("/api/v1/books", {
    data: {
      ...sequel,
      isbns: [sequel.isbn],
      seriesName: "Dune",
      seriesPosition: 2,
      copy: { format: "paperback" },
      ...(await coverOf(request, sequel.isbn)),
    },
  });
  expect(added.status()).toBe(201);
  const allSeries = await request.get("/api/v1/series");
  const { items } = (await allSeries.json()) as {
    items: { id: string; name: string }[];
  };
  const duneSeries = items.find((s) => s.name === "Dune");
  if (!duneSeries) throw new Error("The Dune series was not created.");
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
  await mobile.goto("/library?add=true");
  const dialog = mobile.getByRole("dialog", { name: "Add a book" });
  await dialog
    .getByRole("searchbox", { name: "Title, author or ISBN" })
    .fill(lookedUp.isbn);
  // Open Library sometimes times out; a second lookup usually answers.
  for (let attempt = 1; ; attempt++) {
    await dialog.getByRole("button", { name: "Search", exact: true }).click();
    try {
      await dialog.getByText(lookedUp.title).waitFor({ timeout: 30_000 });
      break;
    } catch (error) {
      if (attempt === 3) throw error;
    }
  }
  // Without the focus ring on the ISBN field.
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
  const aesop = await bookId(request, "Aesop's Fables");

  await page.goto(`/books/${aesop}`);
  await rowAction(page, contentsRow(page, "Audiobook"), "Transcript…");
  const dialog = page.getByRole("dialog", { name: "Transcript" });
  await dialog
    .getByRole("button", { name: "Transcribe in this browser" })
    .waitFor();
  await shoot(page, "transcript", 1400);
  await dialog
    .locator("input[type=file]")
    .setInputFiles(join(import.meta.dirname, "aesops-fables.vtt"));
  await dialog.getByRole("button", { name: "Save transcript" }).click();
  await dialog.getByText(/^Added on/).waitFor();

  await page.goto("/library");
  await page
    .getByRole("searchbox", { name: "Search the library" })
    .fill("kite");
  await page
    .getByRole("region", { name: "In audiobooks" })
    .getByRole("listitem")
    .first()
    .waitFor();
  await shoot(page, "library-lines", 1400);

  await page.goto(`/books/${aesop}`);
  await page
    .getByRole("button", { name: /^(Listen|Continue listening)$/ })
    .first()
    .click();
  const player = page.getByRole("region", { name: "Audiobook player" });
  await player.getByRole("button", { name: "Read along" }).click();
  await player.locator("[aria-current=true][data-line]").waitFor();
  await shoot(page, "read-along", 1400);
});
