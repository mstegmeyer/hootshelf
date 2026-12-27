import type { Page } from "@playwright/test";
import { createBook, importAudiobook } from "../catalogue.ts";
import {
  contentsRow,
  expect,
  rowAction,
  setupAdmin,
  test,
} from "../fixtures.ts";

const title = "Long Road";

type Track = { url: string; duration: number };
type PretendWorker = {
  url: string;
  message?: { language: string; from: number; tracks: Track[] };
  terminated: boolean;
  onmessage?: (event: { data: unknown }) => void;
};
type PretendWindow = Window & { pretendWorkers: PretendWorker[] };

/**
 * CI has no graphics chip, so the page is told whether there is one, and the
 * transcriber is a worker that only says what the test tells it to. Every
 * other worker stays real.
 */
const pretendComputer = (page: Page, { hasGraphics = true } = {}) =>
  page.addInitScript((hasGraphics) => {
    const adapter = hasGraphics ? { features: { has: () => true } } : null;
    const browser = {
      userAgent: "Mozilla/5.0 (X11; Linux x86_64)",
      gpu: { requestAdapter: async () => adapter },
    };
    for (const [name, value] of Object.entries(browser)) {
      Object.defineProperty(navigator, name, {
        get: () => value,
        configurable: true,
      });
    }

    const workers: PretendWorker[] = [];
    (window as unknown as PretendWindow).pretendWorkers = workers;
    window.Worker = new Proxy(window.Worker, {
      construct(RealWorker, [url, options]) {
        if (!/\/transcriber-[\w-]+\.js$/.test(String(url))) {
          return new RealWorker(url, options);
        }
        const worker = {
          url: String(url),
          terminated: false,
          postMessage(message: PretendWorker["message"]) {
            this.message = message;
          },
          terminate() {
            this.terminated = true;
          },
        } as PretendWorker;
        workers.push(worker);
        return worker;
      },
    });
  }, hasGraphics);

/** The `count`th transcriber the page starts, once it has been told what to do. */
async function startedWorker(page: Page, count: number) {
  const started = () =>
    page.evaluate(() => (window as unknown as PretendWindow).pretendWorkers);
  await expect
    .poll(async () => (await started()).filter((w) => w.message).length)
    .toBe(count);
  return (await started())[count - 1] as Required<PretendWorker>;
}

/** Sends the page what the newest transcriber would. */
const say = (page: Page, ...messages: object[]) =>
  page.evaluate((messages) => {
    const worker = (window as unknown as PretendWindow).pretendWorkers.at(-1);
    for (const data of messages) worker?.onmessage?.({ data });
  }, messages);

async function addAudiobook(
  page: Page,
  audiobookDir: string,
  language: string,
) {
  const book = await createBook(page, { title, language, wantToRead: true });
  await importAudiobook(page, audiobookDir, title, ["long.mp3"], {
    attachTo: book.id,
  });
  return book;
}

async function openTranscript(page: Page, bookId: string) {
  await page.goto(`/books/${bookId}`);
  await rowAction(page, contentsRow(page, "Audiobook"), "Transcript…");
  return page.getByRole("dialog", { name: "Transcript" });
}

const transcribe = (dialog: ReturnType<Page["getByRole"]>) =>
  dialog.getByRole("button", { name: "Transcribe in this browser" });

test.describe("on a computer", () => {
  test.beforeEach(() => {
    test.skip(
      test.info().project.name !== "desktop",
      "only a computer transcribes",
    );
  });

  test("transcribes, stops and goes on", async ({ page, audiobookDir }) => {
    await pretendComputer(page);
    await setupAdmin(page);
    const book = await addAudiobook(page, audiobookDir, "de");

    const dialog = await openTranscript(page, book.id);
    await expect(dialog.getByLabel("Spoken language")).toHaveValue("de");
    await transcribe(dialog).click();
    const first = await startedWorker(page, 1);
    expect(first.message).toMatchObject({ language: "de", from: 0 });
    await expect(dialog).toContainText("Keep this tab open");
    await say(
      page,
      { type: "progress", position: 10_000 },
      {
        type: "piece",
        piece: {
          from: 0,
          to: 10_000,
          lines: [{ start: 2000, end: 5000, text: "Der Schnee lag tief." }],
        },
      },
    );
    await dialog.getByRole("button", { name: "Close" }).click();

    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Library", exact: true })
      .click();
    const line = page.getByRole("button", {
      name: `Transcribing “${title}”`,
    });
    await expect(line).toContainText("49%");
    await page
      .getByRole("searchbox", { name: "Search the library" })
      .fill("schnee lag");
    await expect(
      page.getByRole("region", { name: "In audiobooks" }),
    ).toContainText("Der Schnee lag tief.");

    await line.click();
    await dialog.getByRole("button", { name: "Stop" }).click();
    await expect(line).toBeHidden();
    await expect(dialog).toContainText("Transcribed up to");
    expect((await startedWorker(page, 1)).terminated).toBe(true);

    await openTranscript(page, book.id);
    await dialog
      .getByRole("button", { name: /^Continue \(.+ of .+ done\)$/ })
      .click();
    const second = await startedWorker(page, 1);
    expect(second.message).toMatchObject({ language: "de", from: 10_000 });
    const to = second.message.tracks.reduce((sum, t) => sum + t.duration, 0);
    await say(
      page,
      {
        type: "piece",
        piece: {
          from: 10_000,
          to,
          lines: [{ start: 12_000, end: 15_000, text: "So weit man sah." }],
        },
      },
      { type: "finished" },
    );
    await expect(
      page.getByText(`“${title}” is transcribed`, { exact: true }),
    ).toBeVisible();
    await expect(
      dialog.getByText(/^Made in the browser on .+ 2 lines$/),
    ).toBeVisible();
  });

  test("goes on after the page is loaded again, but not after Stop", async ({
    page,
    audiobookDir,
  }) => {
    await pretendComputer(page);
    await setupAdmin(page);
    const book = await addAudiobook(page, audiobookDir, "de");
    const line = page.getByRole("button", { name: `Transcribing “${title}”` });

    const dialog = await openTranscript(page, book.id);
    await transcribe(dialog).click();
    await startedWorker(page, 1);
    const stored = page.waitForResponse(
      (response) =>
        response.url().endsWith("/transcript/lines") &&
        response.request().method() === "POST",
    );
    await say(page, {
      type: "piece",
      piece: { from: 0, to: 10_000, lines: [] },
    });
    await stored;

    await page.reload();
    const { message } = await startedWorker(page, 1);
    expect(message).toMatchObject({ language: "de", from: 10_000 });

    await line.click();
    await dialog.getByRole("button", { name: "Stop" }).click();
    await expect(line).toBeHidden();
    await page.reload();
    await expect(contentsRow(page, "Audiobook")).toBeVisible();
    await expect(line).toBeHidden();
  });

  test("lets only that script run WebAssembly", async ({
    page,
    audiobookDir,
  }) => {
    await pretendComputer(page);
    await setupAdmin(page);
    const book = await addAudiobook(page, audiobookDir, "de");

    const dialog = await openTranscript(page, book.id);
    await transcribe(dialog).click();
    const { url } = await startedWorker(page, 1);

    const policyOf = async (address: string) => {
      const response = await page.request.get(address);
      expect(response.status()).toBe(200);
      return response.headers()["content-security-policy"];
    };
    expect(await policyOf(url)).toContain("'wasm-unsafe-eval'");
    expect(await policyOf(`/books/${book.id}`)).not.toContain("wasm");
  });
});

test("explains why it cannot transcribe", async ({ page, audiobookDir }) => {
  await setupAdmin(page);
  const book = await addAudiobook(page, audiobookDir, "sv");

  const isPhone = test.info().project.name === "phone";
  if (!isPhone) await pretendComputer(page, { hasGraphics: false });
  const dialog = await openTranscript(page, book.id);
  await expect(dialog).toContainText(
    isPhone
      ? "Transcribing works only on a computer."
      : "Try a current version of Chrome, Safari or Firefox.",
  );
  await expect(transcribe(dialog)).toHaveCount(0);
  await expect(
    dialog.getByRole("button", { name: "Upload a transcript" }),
  ).toBeVisible();

  await pretendComputer(page);
  await openTranscript(page, book.id);
  await expect(dialog).toContainText(
    "The speech model does not know this audiobook's language (Swedish).",
  );
  await expect(transcribe(dialog)).toHaveCount(0);
  await expect(
    dialog.getByRole("button", { name: "Upload a transcript" }),
  ).toBeVisible();
});
