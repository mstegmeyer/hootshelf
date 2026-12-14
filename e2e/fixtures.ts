import { type ChildProcess, spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { type AddressInfo, createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as base, expect, type Page } from "@playwright/test";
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
  const freePort = await findFreePort();
  const server = spawn(process.execPath, [serverMain], {
    env: {
      ...process.env,
      ...metadataEnv,
      ...extraEnv,
      NODE_ENV: "production",
      DATA_DIR: dataDir,
      EBOOK_DIR: ebookDir,
      AUDIOBOOK_DIR: audiobookDir,
      PORT: String(freePort),
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const port = await new Promise<string>((resolve, reject) => {
    server.once("exit", (code) =>
      reject(new Error(`server exited with ${code}`)),
    );
    server.stdout?.on("data", (chunk: Buffer) => {
      const match = /listening on port (\d+)/.exec(chunk.toString());
      if (match?.[1]) resolve(match[1]);
    });
  });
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
 */
export const test = base.extend<{
  instance: { url: string; ebookDir: string; audiobookDir: string };
  ebookDir: string;
  audiobookDir: string;
  instanceEnv: Record<string, string>;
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

export async function openAccountMenu(page: Page) {
  await page.getByRole("button", { name: /^(Account|Konto):/ }).click();
}

/**
 * Opens "Edit details", "Update from the catalogue" or "Remove from
 * library…" on a book's page: a header button (the last in its "More actions"
 * menu) on wider screens, an item of the "Edit" menu at phone width.
 */
export async function openBookAction(
  page: Page,
  name: "Edit details" | "Update from the catalogue" | "Remove from library…",
) {
  if ((page.viewportSize()?.width ?? 1280) < 768) {
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await page.getByRole("menuitem", { name }).click();
  } else if (name === "Remove from library…") {
    await page.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name }).click();
  } else {
    await page.getByRole("button", { name }).click();
  }
}

export { expect };
