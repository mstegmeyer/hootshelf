import { mkdtempSync, rmSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTestApp } from "../../test/app.ts";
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

async function upload(env: Record<string, string>, bytes: number) {
  const t = createTestApp(env);
  const token = await t.setupAdmin();
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(bytes)]), "book.epub");
  return t.app.request("/api/v1/books/uploads", {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: form,
  });
}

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
    const token = await t.setupAdmin();
    const big = join(audiobookDir, "big");
    writeFileSync(big, "");
    truncateSync(big, demoMaxTotalBytes + 1);
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(10)]), "book.epub");
    const res = await t.app.request("/api/v1/books/uploads", {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: form,
    });
    expect(res.status).toBe(507);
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
