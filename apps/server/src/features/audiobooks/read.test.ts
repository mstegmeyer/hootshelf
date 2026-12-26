import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  audioMediaType,
  coverOf,
  isAudioFile,
  layoutOf,
  readTrack,
  type TrackInfo,
} from "./read.ts";

const fixture = (name: string) => join(import.meta.dirname, "fixtures", name);

const chapters = [
  { title: "Opening", start: 0 },
  { title: "Middle Part", start: 2000 },
  { title: "Ende", start: 5000 },
];

describe("readTrack", () => {
  it("reads the tags, duration, chapters and hash of an m4b", async () => {
    const track = await readTrack(fixture("book.m4b"), "book.m4b");
    expect(track.duration).toBeGreaterThanOrEqual(6030);
    expect(track.duration).toBeLessThanOrEqual(6045);
    expect(track.title).toBe("Spike Book");
    expect(track.artists).toEqual(["Ada Author"]);
    expect(track.chapters).toEqual(chapters);
    expect(track.path).toBe("book.m4b");
    expect(track.size).toBe(readFileSync(fixture("book.m4b")).length);
    expect(track.sha256).toBe(
      createHash("sha256")
        .update(readFileSync(fixture("book.m4b")))
        .digest("hex"),
    );
  });

  it("reads the track number, title and album of an mp3", async () => {
    const track = await readTrack(fixture("01 one.mp3"), "01 one.mp3");
    expect(track.number).toBe(1);
    expect(track.title).toBe("One");
    expect(track.album).toBe("Two Files");
  });

  it("reads the chapters of an mp3", async () => {
    const track = await readTrack(fixture("chaptered.mp3"), "chaptered.mp3");
    expect(track.chapters.map((c) => c.start)).toEqual([0, 2000, 5000]);
  });
});

function track(over: Partial<TrackInfo> & { path: string }): TrackInfo {
  return {
    size: 1,
    duration: 1000,
    sha256: over.path,
    title: "",
    disc: null,
    number: null,
    chapters: [],
    album: null,
    artists: [],
    narrators: [],
    year: null,
    ...over,
  };
}

describe("layoutOf", () => {
  it("orders by track number and places chapters after the earlier tracks", async () => {
    const one = await readTrack(fixture("01 one.mp3"), "01 one.mp3");
    const two = await readTrack(fixture("02 two.mp3"), "02 two.mp3");
    const layout = layoutOf([two, one]);
    expect(layout.tracks.map((t) => t.path)).toEqual([
      "01 one.mp3",
      "02 two.mp3",
    ]);
    expect(layout.duration).toBe(one.duration + two.duration);
    expect(layout.size).toBe(one.size + two.size);
    expect(layout.chapters).toEqual([
      { title: "One", start: 0 },
      { title: "Two", start: one.duration },
    ]);
    expect(layout.sha256).toBe(
      createHash("sha256")
        .update([one.sha256, two.sha256].join("\n"))
        .digest("hex"),
    );
  });

  it("keeps a file's own chapters and offsets the next file's", async () => {
    const a = await readTrack(fixture("book.m4b"), "a.m4b");
    const b = await readTrack(fixture("chaptered.mp3"), "b.mp3");
    const layout = layoutOf([b, a]);
    expect(layout.chapters).toHaveLength(6);
    expect(layout.chapters[3]).toEqual({ title: "Opening", start: a.duration });
  });

  it("orders untagged files by path in natural order", () => {
    const layout = layoutOf(
      ["10.mp3", "9.mp3", "CD2/1.mp3", "CD1/2.mp3"].map((path) =>
        track({ path }),
      ),
    );
    expect(layout.tracks.map((t) => t.path)).toEqual([
      "9.mp3",
      "10.mp3",
      "CD1/2.mp3",
      "CD2/1.mp3",
    ]);
  });

  it("orders by disc and number when every file has a number", () => {
    const layout = layoutOf([
      track({ path: "a.mp3", disc: 2, number: 1 }),
      track({ path: "b.mp3", disc: 1, number: 2 }),
      track({ path: "c.mp3", disc: 1, number: 1 }),
    ]);
    expect(layout.tracks.map((t) => t.path)).toEqual([
      "c.mp3",
      "b.mp3",
      "a.mp3",
    ]);
  });

  it("orders everything by path when a file has no number", () => {
    const layout = layoutOf([
      track({ path: "b.mp3", number: 1 }),
      track({ path: "a.mp3" }),
    ]);
    expect(layout.tracks.map((t) => t.path)).toEqual(["a.mp3", "b.mp3"]);
  });

  it("titles a track without a title tag by its file name", () => {
    const layout = layoutOf([track({ path: "sub/My File.mp3" })]);
    expect(layout.tracks[0]?.title).toBe("My File");
    expect(layout.chapters).toEqual([{ title: "My File", start: 0 }]);
  });
});

describe("coverOf", () => {
  it("returns the embedded picture", async () => {
    const cover = await coverOf(fixture("cover.m4b"));
    expect(cover?.length).toBeGreaterThan(0);
  });

  it("returns null without one", async () => {
    expect(await coverOf(fixture("book.m4b"))).toBeNull();
  });
});

describe("file names", () => {
  it("knows audio files", () => {
    for (const name of ["a.MP3", "b.m4b", "c.m4a"]) {
      expect(isAudioFile(name)).toBe(true);
    }
    for (const name of ["d.flac", "e.epub", "cover.jpg"]) {
      expect(isAudioFile(name)).toBe(false);
    }
  });

  it("names the media type", () => {
    expect(audioMediaType("a.MP3")).toBe("audio/mpeg");
    expect(audioMediaType("b.m4b")).toBe("audio/mp4");
    expect(audioMediaType("c.m4a")).toBe("audio/mp4");
  });
});

describe("corrupt audio", () => {
  it("rejects unreadable audio files with 400 unreadable_file", async () => {
    const { mkdtempSync, rmSync, writeFileSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { ApiError } = await import("../../api/errors.ts");
    const dir = mkdtempSync(join(tmpdir(), "hootshelf-audio-"));
    try {
      const corrupt = join(dir, "bad.m4b");
      writeFileSync(corrupt, "not real audio bytes");
      let caught: unknown;
      try {
        await readTrack(corrupt, "bad.m4b");
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(ApiError);
      expect((caught as InstanceType<typeof ApiError>).status).toBe(400);
      expect((caught as InstanceType<typeof ApiError>).code).toBe(
        "unreadable_file",
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
