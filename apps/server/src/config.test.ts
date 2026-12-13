import { resolve } from "node:path";
import { expect, test } from "vitest";
import { folders } from "./config.ts";

test("the folders default to ./data, ./ebook and ./audiobook", () => {
  expect(folders({})).toEqual({
    dataDir: resolve("./data"),
    ebookDir: resolve("./ebook"),
    audiobookDir: resolve("./audiobook"),
  });
});

test("EBOOK_DIR and AUDIOBOOK_DIR set the folders", () => {
  const set = folders({ EBOOK_DIR: "/tmp/e", AUDIOBOOK_DIR: "/tmp/a" });
  expect(set.ebookDir).toBe("/tmp/e");
  expect(set.audiobookDir).toBe("/tmp/a");
});

test("LIBRARY_DIR without EBOOK_DIR is refused", () => {
  expect(() => folders({ LIBRARY_DIR: "/tmp/old" })).toThrow(
    "LIBRARY_DIR is now EBOOK_DIR",
  );
});

test("LIBRARY_DIR beside EBOOK_DIR is ignored", () => {
  expect(
    folders({ LIBRARY_DIR: "/tmp/old", EBOOK_DIR: "/tmp/e" }).ebookDir,
  ).toBe("/tmp/e");
});
