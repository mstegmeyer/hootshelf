import { type ChildProcess, spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { type AddressInfo, createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type BrowserContext,
  test as base,
  expect,
  type Locator,
  type Page,
} from "@playwright/test";
import { startMetadataStub } from "./metadata-stub.ts";

const serverMain = join(import.meta.dirname, "../apps/server/dist/main.js");

export const admin = {
  name: "Mara",
  email: "mara@example.com",
  password: "password123",
};

function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, () => {
      const { port } = server.address() as AddressInfo;
      server.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

/** Tries again when the server exits: another program can take the free port first. */
async function startServer(env: NodeJS.ProcessEnv, attempts = 3) {
  const port = await findFreePort();
  const server = spawn(process.execPath, [serverMain], {
    env: { ...env, PORT: String(port) },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const started = await new Promise<boolean>((resolve) => {
    server.once("exit", () => resolve(false));
    server.stdout.on("data", (chunk: Buffer) => {
      if (chunk.includes(`listening on port ${port}`)) resolve(true);
    });
  });
  if (started) return { server, port };
  if (attempts > 1) return startServer(env, attempts - 1);
  throw new Error(`server exited with ${server.exitCode}`);
}

/**
 * Starts the production server on a free port with an empty DATA_DIR and
 * e-book and audiobook folders. Its metadata lookups go where `metadataEnv` points: tests
 * pass the stub's, so that they never reach the real catalogues.
 */
export async function startInstance(
  metadataEnv: Record<string, string>,
  extraEnv: Record<string, string> = {},
) {
  const dataDir = await mkdtemp(join(tmpdir(), "hootshelf-e2e-"));
  const ebookDir = join(dataDir, "ebook");
  const audiobookDir = join(dataDir, "audiobook");
  const env = {
    ...process.env,
    ...metadataEnv,
    ...extraEnv,
    NODE_ENV: "production",
    DATA_DIR: dataDir,
    EBOOK_DIR: ebookDir,
    AUDIOBOOK_DIR: audiobookDir,
  };
  const { server, port } = await startServer(env);
  return {
    url: `http://localhost:${port}`,
    server,
    dataDir,
    ebookDir,
    audiobookDir,
  };
}

export async function stopInstance(server: ChildProcess, dataDir: string) {
  const exited = new Promise((resolve) => server.once("exit", resolve));
  server.kill();
  await exited;
  await rm(dataDir, { recursive: true, force: true });
}

/**
 * Every test runs against its own fresh server instance, so tests never share
 * data and may run in any order. `ebookDir` and `audiobookDir` are that server's e-book and audiobook folders.
 * A test fails when a page breaks the server's Content-Security-Policy, unless
 * it sets `breaksPolicy`: then it fails when none does.
 * What closes is gone at once, unless a test asks for motion or sets `fadesOut`.
 */
export const test = base.extend<{
  instance: { url: string; ebookDir: string; audiobookDir: string };
  ebookDir: string;
  audiobookDir: string;
  instanceEnv: Record<string, string>;
  breaksPolicy: boolean;
  policyViolations: string[];
  noRouterReload: undefined;
  fadesOut: boolean;
  goneAtOnce: undefined;
}>({
  instanceEnv: [{}, { option: true }],
  instance: async ({ instanceEnv }, use) => {
    const stub = await startMetadataStub();
    const { url, server, dataDir, ebookDir, audiobookDir } =
      await startInstance(stub.env, instanceEnv);
    await use({ url, ebookDir, audiobookDir });
    await stopInstance(server, dataDir);
    await stub.close();
  },
  baseURL: async ({ instance }, use) => use(instance.url),
  ebookDir: async ({ instance }, use) => use(instance.ebookDir),
  audiobookDir: async ({ instance }, use) => use(instance.audiobookDir),
  breaksPolicy: [false, { option: true }],
  policyViolations: [
    async ({ browser, breaksPolicy }, use) => {
      const violations: string[] = [];
      const watch = (context: BrowserContext) => {
        context.on("console", (message) => {
          if (/Content.Security.Policy/.test(message.text()))
            violations.push(message.text());
        });
      };
      browser.on("context", watch);
      await use(violations);
      browser.off("context", watch);
      if (breaksPolicy) expect(violations).not.toEqual([]);
      else expect(violations).toEqual([]);
    },
    { auto: true },
  ],
  // The router reloads a page once when loading its code fails, and marks that
  // in the tab. WebKit fails the code still loading when a test moves on with
  // `goto`, and the reload would then win over the new address.
  noRouterReload: [
    async ({ browser }, use) => {
      const markReloaded = (context: BrowserContext) =>
        context.addInitScript(() => {
          if (origin !== "null")
            sessionStorage.setItem(
              "tanstack_router_reload:Importing a module script failed.",
              "1",
            );
        });
      browser.on("context", markReloaded);
      await use(undefined);
      browser.off("context", markReloaded);
    },
    { auto: true },
  ],
  fadesOut: [false, { option: true }],
  // A closed window stays in sight for a moment, also with reduced motion, and
  // a text that is on the page too would be found twice.
  goneAtOnce: [
    async ({ browser, fadesOut }, use) => {
      const cutFades = (context: BrowserContext) =>
        context.addInitScript(() => {
          const sheet = new CSSStyleSheet();
          sheet.replaceSync(
            "@media (prefers-reduced-motion: reduce) { [data-leaving] { animation: none } }",
          );
          document.adoptedStyleSheets.push(sheet);
        });
      if (!fadesOut) browser.on("context", cutFades);
      await use(undefined);
      browser.off("context", cutFades);
    },
    { auto: true },
  ],
});

/** Creates the admin through the setup API; the page is then signed in. */
export async function setupAdmin(page: Page) {
  const res = await page.request.post("/api/v1/setup", { data: admin });
  expect(res.status()).toBe(201);
}

/** Creates a member through the API as the signed-in admin. */
export async function createMember(
  page: Page,
  member = { name: "Ben", email: "ben@example.com", password: "password123" },
) {
  const res = await page.request.post("/api/v1/users", { data: member });
  expect(res.status()).toBe(201);
  return member;
}

/**
 * Noon on a day in December of a year gone by. A test that seeds days of
 * "this year" stops the clock here: in January those days would lie ahead,
 * and the server refuses days in the future.
 */
export const december = new Date(2026, 11, 15, 12);

/**
 * Stops the page's clock at `now`, this moment when left out, and returns it;
 * timers keep running. Midnight or the new year can pass during a test: one
 * that states today's day or year takes it from here, so that the page and
 * the test agree on it to the end.
 */
export async function stopClock(page: Page, now = new Date()) {
  await page.clock.setFixedTime(now);
  return now;
}

/** Sets the signed-in user's language; the next page load shows it. */
export async function setLanguage(page: Page, language: string | null) {
  const res = await page.request.put("/api/v1/account/language", {
    data: { language },
  });
  expect(res.status()).toBe(200);
}

export async function openAccountMenu(page: Page) {
  await page.getByRole("button", { name: /^(Account|Konto):/ }).click();
}

/** Opens a page of the settings, by its name in the list there. */
export async function openSettings(page: Page, name: string) {
  const settings = /^(Settings|Einstellungen)$/;
  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: settings }).click();
  await page
    .getByRole("navigation", { name: settings })
    .getByRole("link", { name })
    .click();
}

/** Picks from the "…" menu in the head of a book's page. */
export async function bookMenu(page: Page, item: string | RegExp) {
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: item }).click();
}

export const editDetails = (page: Page) => bookMenu(page, "Edit details");

/** "Details" on the book page. */
export const bookDetails = (page: Page) =>
  page.getByRole("region", { name: "Details" });

/** A value in the book's details, which a press changes. */
export const detail = (page: Page, label: string) =>
  bookDetails(page).getByRole("button", { name: new RegExp(`^${label}, `) });

/** Presses a value in the details and returns its field. */
export async function openDetail(page: Page, label: string) {
  await detail(page, label).click();
  return bookDetails(page).getByRole("textbox", { name: label, exact: true });
}

/** "Copies and files" on the book page. */
export const bookContents = (page: Page) =>
  page.getByRole("region", { name: "Copies and files" });

/** The rows of "Copies and files" with this name, such as "Audiobook". */
export const contentsRow = (page: Page, name: string | RegExp) =>
  bookContents(page)
    .getByRole("listitem")
    .filter({ has: page.getByText(name, { exact: true }) });

/** Picks an entry from a row's "…". */
export async function rowAction(page: Page, row: Locator, name: string) {
  await row.getByRole("button", { name: /^More for / }).click();
  await page.getByRole("menuitem", { name, exact: true }).click();
}

/** Picks an entry from "Add" above the copies and files. */
export async function addToBook(page: Page, name: string) {
  await bookContents(page)
    .getByRole("button", { name: "Add", exact: true })
    .click();
  await page.getByRole("menuitem", { name }).click();
}

/** Opens "Find or add" and types `text` into its field. */
export async function find(page: Page, text: string) {
  const window = page.getByRole("dialog", { name: "Find or add" });
  await page.getByRole("button", { name: "Find or add" }).click();
  await window.getByRole("combobox", { name: "Find or add" }).fill(text);
  return window;
}

/** Gives the Library a search, as a link does but without loading the page. */
export const searchInAddress = (page: Page, q: string) =>
  page.evaluate((q) => {
    const url = new URL("/library", location.href);
    if (location.pathname === "/library") url.search = location.search;
    if (q) url.searchParams.set("q", q);
    else url.searchParams.delete("q");
    history.pushState(null, "", url);
    dispatchEvent(new PopStateEvent("popstate"));
  }, q);

export { expect };
