import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createTestApp } from "../../test/app.ts";
import { copyFixture } from "../../test/audio.ts";
import { discardStaged, importFolder, readStaged } from "./staged.ts";

const idOf = (name: string) =>
  `import.${Buffer.from(name).toString("base64url")}`;

async function notFound(promise: Promise<unknown>) {
  await expect(promise).rejects.toMatchObject({ status: 404 });
}

describe("staged ids", () => {
  it("resolves an entry of the import folder", async () => {
    const { db, audiobookDir } = createTestApp();
    copyFixture("book.m4b", join(audiobookDir, importFolder, "Spike.m4b"));
    const staged = await readStaged(db, audiobookDir, idOf("Spike.m4b"));
    expect(staged.name).toBe("Spike.m4b");
    expect(staged.single).toBe(true);
    expect(staged.root).toBe(join(audiobookDir, importFolder));
    expect(staged.layout.tracks.map((t) => t.path)).toEqual(["Spike.m4b"]);
    expect(staged.candidate.title).toBe("Spike Book");
  });

  it("refuses names that leave the import folder", async () => {
    const { db, audiobookDir } = createTestApp();
    writeFileSync(join(audiobookDir, "outside.mp3"), "x");
    for (const name of ["../x", "..", "a/b", "../outside.mp3", "a\\b", ""]) {
      await notFound(readStaged(db, audiobookDir, idOf(name)));
      await notFound(discardStaged(audiobookDir, idOf(name)));
    }
    expect(existsSync(join(audiobookDir, "outside.mp3"))).toBe(true);
  });

  it("refuses ids that are not staged", async () => {
    const { db, audiobookDir } = createTestApp();
    mkdirSync(join(audiobookDir, importFolder), { recursive: true });
    for (const id of ["nothing", "import.", idOf("missing"), "x.audio"]) {
      await notFound(readStaged(db, audiobookDir, id));
    }
  });

  it("keeps an import entry on discard", async () => {
    const { audiobookDir } = createTestApp();
    const file = join(audiobookDir, importFolder, "Spike.m4b");
    copyFixture("book.m4b", file);
    await discardStaged(audiobookDir, idOf("Spike.m4b"));
    expect(existsSync(file)).toBe(true);
  });

  it("removes an upload folder on discard and tolerates one that is gone", async () => {
    const { audiobookDir } = createTestApp();
    const id = "00000000-0000-4000-8000-000000000001.audio";
    const folder = join(audiobookDir, "_uploads", id);
    copyFixture("book.m4b", join(folder, "a.m4b"));
    await discardStaged(audiobookDir, id);
    expect(existsSync(folder)).toBe(false);
    await discardStaged(audiobookDir, id);
  });
});
