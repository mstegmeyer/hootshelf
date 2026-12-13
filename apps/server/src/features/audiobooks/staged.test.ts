import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createTestApp } from "../../test/app.ts";
import { copyFixture } from "../../test/audio.ts";
import { importEntry, readStaged } from "./staged.ts";

async function notFound(promise: Promise<unknown>) {
  await expect(promise).rejects.toMatchObject({ status: 404 });
}

describe("import entries", () => {
  it("reads an entry of the import folder", async () => {
    const { db, paths } = createTestApp();
    copyFixture("book.m4b", join(paths.importDir, "Spike.m4b"));
    const entry = await importEntry(paths, "Spike.m4b");
    const staged = await readStaged(db, paths, entry);
    expect(staged.name).toBe("Spike.m4b");
    expect(staged.single).toBe(true);
    expect(staged.root).toBe(paths.importDir);
    expect(staged.layout.tracks.map((t) => t.path)).toEqual(["Spike.m4b"]);
    expect(staged.candidate.title).toBe("Spike Book");
  });

  it("refuses names that leave the import folder", async () => {
    const { audiobookDir, paths } = createTestApp();
    writeFileSync(join(audiobookDir, "outside.mp3"), "x");
    for (const name of ["../x", "..", "a/b", "../outside.mp3", "a\\b", ""]) {
      await notFound(importEntry(paths, name));
    }
    expect(existsSync(join(audiobookDir, "outside.mp3"))).toBe(true);
  });

  it("refuses names that are not there", async () => {
    const { paths } = createTestApp();
    mkdirSync(paths.importDir, { recursive: true });
    await notFound(importEntry(paths, "missing"));
  });
});
