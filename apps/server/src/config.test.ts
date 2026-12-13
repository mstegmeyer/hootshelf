import { join, resolve } from "node:path";
import { expect, test } from "vitest";
import { loadCatalogues, loadPaths } from "./config.ts";

test("the folders default to ./data, ./ebook and ./audiobook", () => {
  expect(loadPaths({})).toMatchObject({
    dataDir: resolve("./data"),
    ebookDir: resolve("./ebook"),
    audiobookDir: resolve("./audiobook"),
  });
});

test("EBOOK_DIR and AUDIOBOOK_DIR set the folders", () => {
  const set = loadPaths({ EBOOK_DIR: "/tmp/e", AUDIOBOOK_DIR: "/tmp/a" });
  expect(set.ebookDir).toBe("/tmp/e");
  expect(set.audiobookDir).toBe("/tmp/a");
});

test("the other folders lie in the data and audiobook folders", () => {
  expect(
    loadPaths({ DATA_DIR: "/tmp/d", AUDIOBOOK_DIR: "/tmp/a" }),
  ).toMatchObject({
    coversDir: join("/tmp/d", "covers"),
    demoCacheDir: join("/tmp/d", "demo-cache"),
    uploadsDir: join("/tmp/a", "_uploads"),
    importDir: join("/tmp/a", "_import"),
  });
});

test("LIBRARY_DIR without EBOOK_DIR is refused", () => {
  expect(() => loadPaths({ LIBRARY_DIR: "/tmp/old" })).toThrow(
    "LIBRARY_DIR is now EBOOK_DIR",
  );
});

test("LIBRARY_DIR beside EBOOK_DIR is ignored", () => {
  expect(
    loadPaths({ LIBRARY_DIR: "/tmp/old", EBOOK_DIR: "/tmp/e" }).ebookDir,
  ).toBe("/tmp/e");
});

test("the catalogues default to the public services, without Google", () => {
  expect(loadCatalogues({})).toEqual({
    openLibrary: "https://openlibrary.org",
    openLibraryCovers: "https://covers.openlibrary.org",
    googleBooks: "https://www.googleapis.com",
    googleBooksApiKey: null,
    dnb: "https://services.dnb.de/sru/dnb",
    dnbCovers: null,
  });
});

test("the catalogue settings lose a trailing slash", () => {
  const set = loadCatalogues({
    OPEN_LIBRARY_URL: "http://localhost:4010/",
    DNB_COVERS_URL: "http://localhost:4020/cover//",
    GOOGLE_BOOKS_API_KEY: "key",
  });
  expect(set).toMatchObject({
    openLibrary: "http://localhost:4010",
    dnbCovers: "http://localhost:4020/cover",
    googleBooksApiKey: "key",
  });
});
