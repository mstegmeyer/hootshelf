import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createTestApp } from "../../test/app.ts";
import { copyFixture } from "../../test/audio.ts";
import { importEntry, importFolder, readStaged } from "./staged.ts";

async function notFound(promise: Promise<unknown>) {
  await expect(promise).rejects.toMatchObject({ status: 404 });
}

describe("import entries", () => {
  it("reads an entry of the import folder", async () => {
    const { db, audiobookDir } = createTestApp();
    copyFixture("book.m4b", join(audiobookDir, importFolder, "Spike.m4b"));
    const entry = await importEntry(audiobookDir, "Spike.m4b");
    const staged = await readStaged(db, audiobookDir, entry);
    expect(staged.name).toBe("Spike.m4b");
    expect(staged.single).toBe(true);
    expect(staged.root).toBe(join(audiobookDir, importFolder));
    expect(staged.layout.tracks.map((t) => t.path)).toEqual(["Spike.m4b"]);
    expect(staged.candidate.title).toBe("Spike Book");
  });

  it("refuses names that leave the import folder", async () => {
    const { audiobookDir } = createTestApp();
    writeFileSync(join(audiobookDir, "outside.mp3"), "x");
    for (const name of ["../x", "..", "a/b", "../outside.mp3", "a\\b", ""]) {
      await notFound(importEntry(audiobookDir, name));
    }
    expect(existsSync(join(audiobookDir, "outside.mp3"))).toBe(true);
  });

  it("refuses names that are not there", async () => {
    const { audiobookDir } = createTestApp();
    mkdirSync(join(audiobookDir, importFolder), { recursive: true });
    await notFound(importEntry(audiobookDir, "missing"));
  });
});
