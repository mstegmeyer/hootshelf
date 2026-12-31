import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createTestApp } from "../../test/app.ts";
import { copyFixture } from "../../test/audio.ts";
import { caseless } from "../files/common.ts";
import { importEntry, readStaged } from "./staged.ts";

vi.mock("../files/common.ts", { spy: true });

async function notFound(promise: Promise<unknown>) {
  await expect(promise).rejects.toMatchObject({ status: 404 });
}

describe("import entries", () => {
  it("reads an entry of the import folder", async () => {
    const { db, paths } = createTestApp();
    copyFixture("book.m4b", join(paths.importDir, "Spike.m4b"));
    const entry = await importEntry(paths, "Spike.m4b");
    const staged = await readStaged(db, entry);
    expect(staged.name).toBe("Spike.m4b");
    expect(staged.single).toBe(true);
    expect(staged.root).toBe(paths.importDir);
    expect(staged.layout.tracks.map((t) => t.path)).toEqual(["Spike.m4b"]);
    expect(staged.candidate.title).toBe("Spike Book");
  });

  // With hundreds of tracks, a search per track would hold the server up.
  it("goes through a folder's names once for the transcript", async () => {
    const { db, paths } = createTestApp();
    const at = (name: string) => join(paths.importDir, "Set", name);
    copyFixture("01 one.mp3", at("01.mp3"));
    copyFixture("02 two.mp3", at("02.mp3"));
    for (let n = 0; n < 40; n++) writeFileSync(at(`00 ${n}.txt`), "");
    for (const name of ["01.VTT", "02.vtt"]) {
      writeFileSync(at(name), "WEBVTT\n\n00:00.500 --> 00:00.900\nx\n");
    }
    const entry = await importEntry(paths, "Set");
    vi.mocked(caseless).mockClear();

    const staged = await readStaged(db, entry);

    expect(staged.transcript?.files).toEqual(["01.VTT", "02.vtt"]);
    expect(vi.mocked(caseless).mock.calls.length).toBeLessThan(60);
  });

  it.each([
    ["is no transcript when its cues cannot be read", "x --> y\nText\n", false],
    ["may have cues without text", "x --> y\n\n00:01 --> 00:02\n \n", true],
    [
      "is read in no time with a long line of arrows",
      "-->".repeat(40_000),
      true,
    ],
  ])("a VTT file %s", async (_, cues, isTranscript) => {
    const { db, paths } = createTestApp();
    const at = (name: string) => join(paths.importDir, "Set", name);
    copyFixture("01 one.mp3", at("01.mp3"));
    copyFixture("02 two.mp3", at("02.mp3"));
    writeFileSync(at("01.vtt"), "WEBVTT\n\n00:00.500 --> 00:00.900\nx\n");
    writeFileSync(at("02.vtt"), `WEBVTT\n\n${cues}`);
    const entry = await importEntry(paths, "Set");
    const start = performance.now();

    const staged = await readStaged(db, entry);

    expect(staged.transcript !== null).toBe(isTranscript);
    expect(performance.now() - start).toBeLessThan(1000);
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
