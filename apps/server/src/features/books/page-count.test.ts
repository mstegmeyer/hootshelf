import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { book } from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { buildEpub, buildPdf } from "../../test/epub.ts";
import {
  estimateMissingPageCounts,
  estimateMissingPageCountsOnce,
  estimatePageCount,
  fillPageCount,
} from "./page-count.ts";

async function setup() {
  const app = createTestApp();
  const token = await app.setupAdmin();
  const call = async (path: string, method = "GET", body?: unknown) => {
    const res = await app.request(`/api/v1${path}`, { method, token, body });
    return { status: res.status, body: await res.json() };
  };
  const attach = async (
    bookId: string,
    bytes: Uint8Array,
    replace?: boolean,
  ) => {
    const upload = await app.upload(token, [{ name: "book.pdf", bytes }]);
    return call(`/books/${bookId}/files`, "POST", { upload, replace });
  };
  const addFile = async (bytes: Uint8Array, input: Record<string, unknown>) => {
    const upload = await app.upload(token, [{ name: "book.epub", bytes }]);
    return call("/books", "POST", { ...input, upload });
  };
  const onDisk = (path: string) => join(app.ebookDir, path);
  const pageCountOf = async (id: string) =>
    (await call(`/books/${id}`)).body.pageCount;
  return { app, call, attach, addFile, onDisk, pageCountOf };
}

describe("estimating page counts", () => {
  const long = `<p>${"word ".repeat(9000)}</p>`;

  it("estimates pages from an EPUB's text: 1500 characters each, from 15,000 on", () => {
    expect(estimatePageCount(44_999)).toBe(30);
    expect(estimatePageCount(15_000)).toBe(10);
    expect(estimatePageCount(14_999)).toBeNull();
    expect(estimatePageCount(0)).toBeNull();
    expect(estimatePageCount(null)).toBeNull();
  });

  it("gives a book without a page count the EPUB's estimate", async () => {
    const { addFile, pageCountOf } = await setup();
    const added = await addFile(buildEpub({ title: "Long", text: long }), {
      title: "Long",
    });
    expect(await pageCountOf(added.body.id)).toBe(30);
  });

  it("keeps a page count that is already there", async () => {
    const { addFile, call, pageCountOf, attach } = await setup();
    const added = await addFile(buildEpub({ title: "Counted", text: long }), {
      title: "Counted",
      pageCount: 480,
    });
    expect(await pageCountOf(added.body.id)).toBe(480);
    // and when an EPUB is attached later to a book that has one:
    const created = await call("/books", "POST", {
      title: "Paper",
      pageCount: 200,
      copy: {},
    });
    await attach(created.body.id, buildEpub({ title: "Paper", text: long }));
    expect(await pageCountOf(created.body.id)).toBe(200);
  });

  it("estimates nothing from an EPUB with little or no text, a protected one or a PDF", async () => {
    const { addFile, pageCountOf } = await setup();
    for (const [title, bytes] of [
      ["Pictures", buildEpub({ title: "Pictures", text: "<p>A cat.</p>" })],
      ["Empty", buildEpub({ title: "Empty", text: "" })],
      ["Locked", buildEpub({ title: "Locked", text: long, encryption: "drm" })],
      ["Scan", buildPdf()],
    ] as const) {
      const added = await addFile(bytes, { title });
      expect(await pageCountOf(added.body.id)).toBeNull();
    }
  });

  it("fills page counts for files already in the library, once", async () => {
    const { app, addFile, call, onDisk, pageCountOf } = await setup();
    const added = await addFile(buildEpub({ title: "Old", text: long }), {
      title: "Old",
    });
    const gone = await addFile(buildEpub({ title: "Gone", text: long }), {
      title: "Gone",
    });
    app.db.update(book).set({ pageCount: null }).run();
    const goneFile = (await call(`/books/${gone.body.id}`)).body.files[0];
    rmSync(onDisk(goneFile.path));
    expect(await estimateMissingPageCounts(app.db, app.ebookDir)).toBe(1);
    expect(await pageCountOf(added.body.id)).toBe(30);
    expect(await pageCountOf(gone.body.id)).toBeNull();
    expect(await estimateMissingPageCounts(app.db, app.ebookDir)).toBe(0);
  });

  it("sets a page count only where there is none", async () => {
    const { app, call } = await setup();
    const counted = (
      await call("/books", "POST", {
        title: "Counted",
        pageCount: 200,
        copy: {},
      })
    ).body;
    const bare = (await call("/books", "POST", { title: "Bare", copy: {} }))
      .body;
    expect(fillPageCount(app.db, counted.id, 30)).toBe(false);
    expect(fillPageCount(app.db, bare.id, 30)).toBe(true);
    expect((await call(`/books/${counted.id}`)).body.pageCount).toBe(200);
    expect((await call(`/books/${bare.id}`)).body.pageCount).toBe(30);
  });

  it("never estimates fewer pages than were already logged", async () => {
    const { app, addFile, call, pageCountOf } = await setup();
    const added = await addFile(buildEpub({ title: "Read", text: long }), {
      title: "Read",
    });
    await call(`/reading/books/${added.body.id}`, "PUT", {
      status: "reading",
      date: "2026-11-01",
    });
    app.db.update(book).set({ pageCount: null }).run();
    const progress = await call(
      `/reading/books/${added.body.id}/progress`,
      "POST",
      { date: "2026-11-01", page: 120 },
    );
    expect(progress.status).toBe(200);
    expect(await estimateMissingPageCounts(app.db, app.ebookDir)).toBe(0);
    expect(await pageCountOf(added.body.id)).toBeNull();
  });

  it("makes the start-up pass only once", async () => {
    const { app, addFile, pageCountOf } = await setup();
    const { dataDir } = app.paths;
    const added = await addFile(buildEpub({ title: "Old", text: long }), {
      title: "Old",
    });
    app.db.update(book).set({ pageCount: null }).run();
    await estimateMissingPageCountsOnce(app.db, app.paths);
    expect(await pageCountOf(added.body.id)).toBe(30);
    expect(existsSync(join(dataDir, "page-counts-estimated"))).toBe(false);
    app.db.update(book).set({ pageCount: null }).run();
    await estimateMissingPageCountsOnce(app.db, app.paths);
    expect(await pageCountOf(added.body.id)).toBeNull();
  });

  it("migrates the legacy marker file without re-running the pass", async () => {
    const { app, addFile, pageCountOf } = await setup();
    const { dataDir } = app.paths;
    const marker = join(dataDir, "page-counts-estimated");
    const added = await addFile(buildEpub({ title: "Old", text: long }), {
      title: "Old",
    });
    app.db.update(book).set({ pageCount: null }).run();
    writeFileSync(marker, "");
    await estimateMissingPageCountsOnce(app.db, app.paths);
    expect(await pageCountOf(added.body.id)).toBeNull();
    expect(existsSync(marker)).toBe(false);
    // Still skipped on subsequent starts once the marker file is gone.
    await estimateMissingPageCountsOnce(app.db, app.paths);
    expect(await pageCountOf(added.body.id)).toBeNull();
  });
});
