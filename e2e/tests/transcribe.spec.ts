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
  message?: {
    model: string;
    language: string;
    from: number;
    tracks: Track[];
  };
  terminated: boolean;
  onmessage?: (event: { data: unknown }) => void;
};
type PretendWindow = Window & { pretendWorkers: PretendWorker[] };

/**
 * CI has no graphics chip, so the page is told whether there is one, and the
 * transcriber is a worker that only says what the test tells it to. Every
 * other worker stays real.
 */
const pretendDevice = (
  page: Page,
  {
    hasGraphics = true,
    userAgent = "Mozilla/5.0 (X11; Linux x86_64)",
  }: { hasGraphics?: boolean; userAgent?: string } = {},
) =>
  page.addInitScript(
    ({ hasGraphics, userAgent }) => {
      const adapter = hasGraphics ? { features: { has: () => true } } : null;
      const browser = {
        userAgent,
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
    },
    { hasGraphics, userAgent },
  );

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
  { title: name, file } = { title, file: "long.mp3" },
) {
  const book = await createBook(page, {
    title: name,
    language: language || undefined,
    wantToRead: true,
  });
  await importAudiobook(page, audiobookDir, name, [file], {
    attachTo: book.id,
  });
  return book;
}

async function openTranscript(
  page: Page,
  bookId: string,
  entry: "Add a transcript" | "Manage transcript" = "Add a transcript",
) {
  await page.goto(`/books/${bookId}`);
  await rowAction(page, contentsRow(page, "Audiobook"), entry);
  return page.getByRole("dialog", { name: "Transcript" });
}

const best = "Cohere Transcribe 2.0";
const small = "Cohere Transcribe 2.0 Nano";

/** The whole audiobook as one piece, for a transcriber that begins at 0. */
async function finish(
  page: Page,
  worker: Required<PretendWorker>,
  text: string,
) {
  const to = worker.message.tracks.reduce((sum, t) => sum + t.duration, 0);
  await say(
    page,
    {
      type: "piece",
      piece: { from: 0, to, lines: [{ start: 2000, end: 5000, text }] },
    },
    { type: "finished" },
  );
}

const transcribe = (dialog: ReturnType<Page["getByRole"]>) =>
  dialog.getByRole("button", { name: "Make a transcript" });

const openOptions = (dialog: ReturnType<Page["getByRole"]>) =>
  dialog.getByRole("button", { name: "Options" }).click();

/** Opens what is folded under "More" and presses one of it. */
async function manage(dialog: ReturnType<Page["getByRole"]>, action: string) {
  await dialog.getByRole("button", { name: "More", exact: true }).click();
  await dialog.getByRole("button", { name: action, exact: true }).click();
}

/** What the menu says about work that runs or has ended. */
const activity = (page: Page, words: string) =>
  page
    .getByRole("navigation", { name: "Main" })
    .getByRole("button", { name: words });

test.describe("on a computer", () => {
  test.beforeEach(() => {
    test.skip(
      test.info().project.name !== "desktop",
      "only a computer transcribes",
    );
  });

  test("transcribes, stops and goes on", async ({ page, audiobookDir }) => {
    await pretendDevice(page);
    await setupAdmin(page);
    const book = await addAudiobook(page, audiobookDir, "de");

    const dialog = await openTranscript(page, book.id);
    await expect(dialog.getByLabel("Spoken language")).toBeHidden();
    await openOptions(dialog);
    await expect(dialog.getByLabel("Spoken language")).toHaveValue("de");
    await expect(dialog).toContainText("German, as in the book");
    await transcribe(dialog).click();
    const first = await startedWorker(page, 1);
    expect(first.message).toMatchObject({
      model: best,
      language: "de",
      from: 0,
    });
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
    // The lines as they come.
    await expect(dialog).toContainText("Der Schnee lag tief.");
    await say(page, {
      type: "piece",
      piece: {
        from: 10_000,
        to: 14_000,
        lines: [{ start: 11_000, end: 13_000, text: "Kein Laut." }],
      },
    });
    await expect(dialog).toContainText("Kein Laut.");
    await expect(dialog.getByRole("button", { name: "Stop" })).toBeFocused();
    await expect(dialog).toContainText("49%");
    await dialog.getByRole("button", { name: "Close" }).click();

    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Library", exact: true })
      .click();
    const pill = activity(page, "Writing a transcript");
    await expect(pill).toContainText(`${title}, 49%`);
    await page
      .getByRole("searchbox", { name: "Search the library" })
      .fill("schnee lag");
    await expect(
      page.getByRole("region", { name: "In audiobooks" }),
    ).toContainText("Der Schnee lag tief.");

    await pill.click();
    await dialog.getByRole("button", { name: "Stop" }).click();
    await expect(pill).toBeHidden();
    await expect(dialog).toContainText("Transcribed up to");
    await expect(
      dialog.getByRole("button", { name: /^Continue/ }),
    ).toBeFocused();
    expect((await startedWorker(page, 1)).terminated).toBe(true);

    await openTranscript(page, book.id, "Manage transcript");
    await dialog
      .getByRole("button", { name: /^Continue \(.+ of .+ done\)$/ })
      .click();
    const second = await startedWorker(page, 1);
    expect(second.message).toMatchObject({ language: "de", from: 14_000 });
    const to = second.message.tracks.reduce((sum, t) => sum + t.duration, 0);
    await say(
      page,
      {
        type: "piece",
        piece: {
          from: 14_000,
          to,
          lines: [{ start: 15_000, end: 18_000, text: "So weit man sah." }],
        },
      },
      { type: "finished" },
    );
    await expect(
      dialog.getByText(`“${title}” is transcribed`, { exact: true }),
    ).toBeVisible();
    await expect(
      dialog.getByText(
        /^Made in the browser on .+ with Cohere Transcribe 2\.0 · 3 lines$/,
      ),
    ).toBeVisible();
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(dialog).toBeHidden();

    // It says so until it is pressed.
    const ready = activity(page, "Transcript ready");
    await expect(ready).toContainText(title);
    await ready.click();
    await expect(dialog).toContainText("Made in the browser on");
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(ready).toBeHidden();
  });

  test("reads out that a transcript starts and ends, but not how far it is", async ({
    page,
    audiobookDir,
  }) => {
    await pretendDevice(page);
    await setupAdmin(page);
    const book = await addAudiobook(page, audiobookDir, "de");
    const dialog = await openTranscript(page, book.id);
    await page.evaluate(() => {
      const spoken: string[] = [];
      Object.assign(window, { spoken });
      const region = document.querySelector("p[aria-live=polite]");
      if (!region) throw new Error("no live region");
      new MutationObserver(() => {
        if (region.textContent) spoken.push(region.textContent);
      }).observe(region, { childList: true, subtree: true });
    });
    await transcribe(dialog).click();
    const worker = await startedWorker(page, 1);
    await dialog.getByRole("button", { name: "Close" }).click();
    const pill = activity(page, "Writing a transcript");
    for (const share of [0.25, 0.5]) {
      const total = worker.message.tracks.reduce((s, t) => s + t.duration, 0);
      await say(page, { type: "progress", position: total * share });
      await expect(pill).toContainText(`${share * 100}%`);
    }
    await finish(page, worker, "Es war einmal.");
    await expect(activity(page, "Transcript ready")).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { spoken: string[] }).spoken),
      )
      .toEqual([
        `Writing a transcript, ${title}`,
        `Transcript ready, ${title}`,
      ]);
  });

  test("says why a transcript stopped until that is pressed", async ({
    page,
    audiobookDir,
  }) => {
    await pretendDevice(page);
    await setupAdmin(page);
    const book = await addAudiobook(page, audiobookDir, "de");
    const dialog = await openTranscript(page, book.id);
    await transcribe(dialog).click();
    await startedWorker(page, 1);
    await dialog.getByRole("button", { name: "Close" }).click();
    await say(page, { type: "failed", reason: "unreadable" });

    const failed = activity(page, "Transcript stopped");
    await expect(failed).toContainText(title);
    await expect(failed).toContainText(
      "This browser cannot read this audiobook's files.",
    );
    await failed.click();
    await expect(dialog).toContainText(
      "This browser cannot read this audiobook's files.",
    );
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(failed).toBeHidden();
  });

  test("a transcript that waits to start again no longer counts as stopped", async ({
    page,
    audiobookDir,
  }) => {
    await pretendDevice(page);
    await setupAdmin(page);
    const first = await addAudiobook(page, audiobookDir, "de");
    await addAudiobook(page, audiobookDir, "de", {
      title: "Short Road",
      file: "01 one.mp3",
    });
    const dialog = await openTranscript(page, first.id);
    await transcribe(dialog).click();
    await startedWorker(page, 1);
    await dialog.getByRole("button", { name: "Close" }).click();
    const open = async (name: string) => {
      await page
        .getByRole("navigation", { name: "Main" })
        .getByRole("link", { name: "Library", exact: true })
        .click();
      await page
        .getByRole("link", { name: new RegExp(name) })
        .first()
        .click();
      await rowAction(page, contentsRow(page, "Audiobook"), "Add a transcript");
      await transcribe(dialog).click();
      await dialog.getByRole("button", { name: "Close" }).click();
    };
    await open("Short Road");
    await say(page, { type: "failed", reason: "unreadable" });
    await expect(activity(page, "Transcript stopped")).toContainText(title);
    await open(title);
    await expect(activity(page, "Transcript stopped")).toBeHidden();
    const pill = activity(page, "Writing a transcript");
    await expect(pill).toContainText("Short Road");
    await expect(pill).toContainText("+1");
  });

  test("offers two models and makes a finished transcript anew", async ({
    page,
    audiobookDir,
  }) => {
    await pretendDevice(page);
    await setupAdmin(page);
    const book = await addAudiobook(page, audiobookDir, "de");

    const dialog = await openTranscript(page, book.id);
    await openOptions(dialog);
    const models = dialog.getByRole("group", { name: "Speech model" });
    await expect(
      models.getByRole("radio", { name: "Best quality" }),
    ).toBeChecked();
    await expect(
      models.getByRole("link", { name: "Made by Cohere" }).first(),
    ).toHaveAttribute(
      "href",
      "https://huggingface.co/CohereLabs/cohere-transcribe-2.0",
    );
    await expect(dialog).toContainText("the device may get hot");
    await models.getByRole("radio", { name: "Small" }).check();
    await transcribe(dialog).click();
    const first = await startedWorker(page, 1);
    expect(first.message).toMatchObject({ model: small, from: 0 });
    await finish(page, first, "Der Schnee lag tief.");
    await expect(
      dialog.getByText(/with Cohere Transcribe 2\.0 Nano · 1 line$/),
    ).toBeVisible();
    await dialog.getByRole("button", { name: "Done" }).click();

    await rowAction(page, contentsRow(page, "Audiobook"), "Manage transcript");
    await manage(dialog, "Make it again");
    await expect(dialog).toContainText(
      "This replaces the transcript that is there.",
    );
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await dialog
      .getByRole("button", { name: "Make it again", exact: true })
      .click();
    await transcribe(dialog).click();
    const second = await startedWorker(page, 2);
    expect(second.message).toMatchObject({ model: best, from: 0 });
    await finish(page, second, "Der Schnee lag hoch.");
    await expect(
      dialog.getByText(/with Cohere Transcribe 2\.0 · 1 line$/),
    ).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Done" })).toBeVisible();
  });

  test("a transcript begun after a removal is not removed with the old one", async ({
    page,
    audiobookDir,
  }) => {
    await page.clock.install();
    await pretendDevice(page);
    await setupAdmin(page);
    const book = await addAudiobook(page, audiobookDir, "de");
    const dialog = await openTranscript(page, book.id);
    await transcribe(dialog).click();
    await finish(page, await startedWorker(page, 1), "Der Schnee lag tief.");
    await dialog.getByRole("button", { name: "Done" }).click();

    const changes: string[] = [];
    page.on("request", (request) => {
      if (/\/transcript(\/lines)?$/.test(new URL(request.url()).pathname)) {
        if (request.method() !== "GET") changes.push(request.method());
      }
    });
    await rowAction(page, contentsRow(page, "Audiobook"), "Manage transcript");
    await manage(dialog, "Remove");
    await expect(
      dialog.getByRole("button", { name: "Undo: Transcript removed" }),
    ).toBeVisible();
    const release = Promise.withResolvers<void>();
    await page.route("**/transcript?*", async (route) => {
      await release.promise;
      await route.continue();
    });
    await transcribe(dialog).click();
    // While the old one is being removed.
    await expect(transcribe(dialog)).toHaveAttribute("aria-busy", "true");
    release.resolve();
    const second = await startedWorker(page, 2);
    expect(second.message).toMatchObject({ from: 0 });
    await finish(page, second, "Der Schnee lag hoch.");
    await expect(dialog.getByText(/with Cohere .* 1 line$/)).toBeVisible();
    expect(changes).toEqual(["DELETE", "POST"]);
    await page.clock.fastForward(20_000);
    await expect(dialog.getByText(/with Cohere .* 1 line$/)).toBeVisible();
    expect(changes).toEqual(["DELETE", "POST"]);
  });

  test("goes on after the page is loaded again, but not after Stop", async ({
    page,
    audiobookDir,
  }) => {
    await pretendDevice(page);
    await setupAdmin(page);
    const book = await addAudiobook(page, audiobookDir, "de");
    const pill = activity(page, "Writing a transcript");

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

    await pill.click();
    await dialog.getByRole("button", { name: "Stop" }).click();
    await expect(pill).toBeHidden();
    await page.reload();
    await expect(contentsRow(page, "Audiobook")).toBeVisible();
    await expect(pill).toBeHidden();
  });

  test("keeps the player's panel to the lines while one is unfinished", async ({
    page,
    audiobookDir,
  }) => {
    await pretendDevice(page);
    await setupAdmin(page);
    const book = await addAudiobook(page, audiobookDir, "de");
    const { files } = await (
      await page.request.get(`/api/v1/books/${book.id}`)
    ).json();
    const url = `/api/v1/files/${files[0].id}/transcript`;
    const { createdAt } = await (await page.request.get(url)).json();
    const lines = [{ start: 2000, end: 5000, text: "Der Schnee lag tief." }];
    const saved = await page.request.post(`${url}/lines`, {
      data: { createdAt, model: best, from: 0, to: 10_000, lines },
    });
    expect(saved.status()).toBe(200);

    await page.goto(`/books/${book.id}`);
    await page.getByRole("button", { name: "Listen", exact: true }).click();
    await page.getByRole("button", { name: "Just looking" }).click();
    const bar = page.getByRole("region", { name: "Audiobook player" });
    await bar.getByRole("button", { name: "Transcript", exact: true }).click();
    await expect(bar).toContainText("Transcribed up to 0 min");
    const options = bar.getByRole("button", { name: "Options" });
    await expect(options).toHaveCount(0);
    await bar.getByRole("button", { name: "Continue", exact: true }).click();
    const worker = await startedWorker(page, 1);
    expect(worker.message).toMatchObject({ model: best, from: 10_000 });
    const stop = bar.getByRole("button", { name: "Stop", exact: true });
    await expect(stop).toBeFocused();
    await expect(bar.locator("progress")).toHaveCount(0);
    await stop.click();
    await bar.getByRole("button", { name: "More", exact: true }).click();
    await expect(options).toBeVisible();
  });

  test("lets only that script run WebAssembly", async ({
    page,
    audiobookDir,
  }) => {
    await pretendDevice(page);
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

test("offers a phone only what runs on it", async ({ page, audiobookDir }) => {
  const userAgent =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) Safari/605";
  await pretendDevice(page, { userAgent });
  await setupAdmin(page);
  const book = await addAudiobook(page, audiobookDir, "de");

  const dialog = await openTranscript(page, book.id);
  await expect(dialog).toContainText("the device may get hot");
  await expect(dialog).toContainText("Better not over mobile data.");
  await openOptions(dialog);
  await expect(dialog).toContainText(small);
  await expect(dialog.getByRole("radio")).toHaveCount(0);
  await expect(dialog).not.toContainText("Best quality");
  await transcribe(dialog).click();
  const worker = await startedWorker(page, 1);
  expect(worker.message).toMatchObject({ model: small, from: 0 });
  await expect(dialog).toContainText("Keep this page open and in front");
  const stored = page.waitForResponse((response) =>
    response.url().endsWith("/transcript/lines"),
  );
  await say(page, { type: "piece", piece: { from: 0, to: 10_000, lines: [] } });
  await stored;
  await dialog.getByRole("button", { name: "Stop" }).click();
  await expect(dialog.getByRole("button", { name: /^Continue/ })).toBeVisible();
});

test("offers to start over what another device began", async ({
  page,
  audiobookDir,
}) => {
  await setupAdmin(page);
  const book = await addAudiobook(page, audiobookDir, "de");
  const { files } = await (
    await page.request.get(`/api/v1/books/${book.id}`)
  ).json();
  const url = `/api/v1/files/${files[0].id}/transcript`;
  const { createdAt } = await (await page.request.get(url)).json();
  const saved = await page.request.post(`${url}/lines`, {
    data: { createdAt, model: best, from: 0, to: 10_000, lines: [] },
  });
  expect(saved.status()).toBe(200);

  await pretendDevice(page, { userAgent: "Mozilla/5.0 (Linux; Android 16)" });
  const dialog = await openTranscript(page, book.id, "Manage transcript");
  await expect(dialog).toContainText(
    "started with Cohere Transcribe 2.0, which does not run here",
  );
  await dialog.getByRole("button", { name: "Start over" }).click();
  const worker = await startedWorker(page, 1);
  expect(worker.message).toMatchObject({ model: small, from: 0 });
});

test("explains why it cannot transcribe", async ({ page, audiobookDir }) => {
  await setupAdmin(page);
  const book = await addAudiobook(page, audiobookDir, "sv");

  await pretendDevice(page, { hasGraphics: false });
  const dialog = await openTranscript(page, book.id);
  await expect(dialog).toContainText(
    "Try a current version of Chrome, Safari or Firefox.",
  );
  await expect(transcribe(dialog)).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Upload it" })).toBeVisible();

  await pretendDevice(page);
  await openTranscript(page, book.id);
  await expect(dialog).toContainText(
    "The speech model does not know this audiobook's language (Swedish).",
  );
  await expect(transcribe(dialog)).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Upload it" })).toBeVisible();
});

test("asks for the language of a book that has none", async ({
  page,
  audiobookDir,
}) => {
  await pretendDevice(page);
  await setupAdmin(page);
  const book = await addAudiobook(page, audiobookDir, "");

  const dialog = await openTranscript(page, book.id);
  const language = dialog.getByLabel("Spoken language");
  await expect(language).toHaveAttribute("aria-invalid", "true");
  await transcribe(dialog).click();
  await expect(dialog.getByRole("alert")).toHaveText(
    "Choose the language first",
  );
  await expect(language).toBeFocused();
  await language.selectOption("de");
  await transcribe(dialog).click();
  await startedWorker(page, 1);
});
