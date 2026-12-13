import { mkdtempSync, rmSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTestApp } from "../../test/app.ts";
import { image } from "../../test/epub.ts";
import { assertRoom, demoMaxTotalBytes } from "./limits.ts";

const folders: string[] = [];
afterEach(() => {
  for (const dir of folders.splice(0)) rmSync(dir, { recursive: true });
});

function filledFolders() {
  const [a, b] = [0, 1].map(() => {
    const dir = mkdtempSync(join(tmpdir(), "demo-limits-"));
    folders.push(dir);
    writeFileSync(join(dir, "file"), Buffer.alloc(2000));
    return dir;
  });
  return [a, b] as [string, string];
}

/** Sends the first piece of an e-book of `total` bytes. */
async function firstPiece(t: ReturnType<typeof createTestApp>, total: number) {
  const token = await t.setupAdmin();
  const id = await t.startUpload(token);
  const query = new URLSearchParams({
    name: "book.epub",
    offset: "0",
    total: String(total),
  });
  return t.app.request(`/api/v1/uploads/${id}/files?${query}`, {
    method: "PUT",
    headers: { authorization: `Bearer ${token}` },
    body: new Blob([new Uint8Array(Math.min(total, 10))]),
  });
}

const upload = (env: Record<string, string>, total: number) =>
  firstPiece(createTestApp(env), total);

describe("demo limits", () => {
  it("refuses files once the folders are full", async () => {
    const [a, b] = filledFolders();
    await expect(assertRoom([a, b], 3000)).rejects.toMatchObject({
      status: 507,
      code: "demo_full",
    });
  });

  it("allows files while there is room", async () => {
    const [a, b] = filledFolders();
    await expect(assertRoom([a, b], 5000)).resolves.toBeUndefined();
  });

  it("counts the audiobook folder towards the room", async () => {
    const audiobookDir = mkdtempSync(join(tmpdir(), "demo-audiobooks-"));
    folders.push(audiobookDir);
    const t = createTestApp({ DEMO: "on", AUDIOBOOK_DIR: audiobookDir });
    const big = join(audiobookDir, "big");
    writeFileSync(big, "");
    truncateSync(big, demoMaxTotalBytes + 1);
    const res = await firstPiece(t, 10);
    expect(res.status).toBe(507);
  });

  it("refuses a cover when the demo is full", async () => {
    const t = createTestApp({ DEMO: "on" });
    const token = await t.setupAdmin();
    const book = await t.request("/api/v1/books", {
      method: "POST",
      token,
      body: { title: "Dune", copy: {} },
    });
    const { id } = (await book.json()) as { id: string };
    const big = join(t.paths.dataDir, "big");
    writeFileSync(big, "");
    truncateSync(big, demoMaxTotalBytes + 1);
    const form = new FormData();
    form.set("file", new Blob([await image("png")]), "cover.png");
    const res = await t.app.request(`/api/v1/books/${id}/cover`, {
      method: "PUT",
      headers: { authorization: `Bearer ${token}` },
      body: form,
    });
    expect(res.status).toBe(507);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      "demo_full",
    );
  });

  it("caps a file at 20 MB in demo mode", async () => {
    const res = await upload({ DEMO: "on" }, 21 * 1024 * 1024);
    expect(res.status).toBe(413);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      "file_too_large",
    );
  });

  it("keeps the normal cap without DEMO", async () => {
    const res = await upload({}, 21 * 1024 * 1024);
    expect(res.status).not.toBe(413);
  });
});
