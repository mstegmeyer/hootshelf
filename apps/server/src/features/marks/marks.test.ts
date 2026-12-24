import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createTestApp } from "../../test/app.ts";
import { buildEpub, buildPdf } from "../../test/epub.ts";

async function setup() {
  const app = createTestApp();
  const adminToken = await app.setupAdmin();
  const as = (token: string) => {
    const call = async (path: string, method = "GET", body?: unknown) => {
      const res = await app.request(`/api/v1${path}`, { method, token, body });
      const text = await res.text();
      return { status: res.status, body: text ? JSON.parse(text) : null };
    };
    return {
      call,
      put: (body: object, id = randomUUID()) =>
        call(`/marks/${id}`, "PUT", body),
      of: async (bookId: string) =>
        (await call(`/books/${bookId}/marks`)).body.items,
    };
  };
  const admin = as(adminToken);
  const upload = (name: string, bytes: Uint8Array) =>
    app.upload(adminToken, [{ name, bytes }]);
  const addBook = async (name: string, bytes: Uint8Array) => {
    const added = await admin.call("/books", "POST", {
      title: "Dune",
      upload: await upload(name, bytes),
    });
    if (added.status !== 201) throw new Error(JSON.stringify(added.body));
    return added.body.id as string;
  };
  const attach = async (bookId: string, name: string, bytes: Uint8Array) => {
    const res = await admin.call(`/books/${bookId}/files`, "POST", {
      upload: await upload(name, bytes),
      replace: true,
    });
    if (res.status !== 201) throw new Error(JSON.stringify(res.body));
  };
  const fileId = async (bookId: string) =>
    (await admin.call(`/books/${bookId}`)).body.files[0].id as string;
  const removeFile = async (bookId: string) =>
    admin.call(`/files/${await fileId(bookId)}`, "DELETE");
  const addMember = async () => {
    await admin.call("/users", "POST", {
      name: "Member",
      email: "member@example.com",
      password: "password123",
    });
    const { token } = await app.signIn("member@example.com", "password123");
    return as(token ?? "");
  };
  return { admin, addBook, attach, fileId, removeFile, addMember };
}

const audio = (name: string) =>
  new Uint8Array(
    readFileSync(
      join(import.meta.dirname, "..", "audiobooks", "fixtures", name),
    ),
  );

const chapter = (href: string, body: string) => ({
  href,
  title: href,
  body: `<p>${body}</p>`,
});

const epub = (...chapters: ReturnType<typeof chapter>[]) =>
  buildEpub({ title: "Dune", chapters });

const place = (href: string, highlight: string) =>
  JSON.stringify({
    href: `OEBPS/${href}`,
    type: "application/xhtml+xml",
    title: "One",
    locations: { progression: 0, totalProgression: 0 },
    text: { before: "", highlight, after: "" },
  });

const bookmark = (bookId: string, highlight = "the spice must flow") => ({
  bookId,
  format: "epub",
  locator: place("one.xhtml", highlight),
});

const first = epub(chapter("one.xhtml", "And the spice must flow, he said."));

describe("bookmarks", () => {
  it("are their owner's alone", async () => {
    const { admin, addBook, addMember } = await setup();
    const bookId = await addBook("a.epub", first);
    const member = await addMember();
    const id = randomUUID();
    expect((await admin.put(bookmark(bookId), id)).status).toBe(200);
    expect(await member.of(bookId)).toEqual([]);
    expect((await member.call("/marks")).body.items).toEqual([]);
    expect((await member.put(bookmark(bookId), id)).status).toBe(404);
    expect((await member.call(`/marks/${id}`, "DELETE")).status).toBe(204);
    expect(await admin.of(bookId)).toHaveLength(1);
  });

  it("add nothing when sent again, and take a new note", async () => {
    const { admin, addBook } = await setup();
    const bookId = await addBook("a.epub", first);
    const id = randomUUID();
    await admin.put(bookmark(bookId), id);
    await admin.put({ ...bookmark(bookId), note: " Look up " }, id);
    await admin.put(bookmark(bookId), id);
    expect(await admin.of(bookId)).toEqual([
      expect.objectContaining({ id, note: "Look up", found: true }),
    ]);
    await admin.call(`/marks/${id}`, "DELETE");
    expect((await admin.call(`/marks/${id}`, "DELETE")).status).toBe(204);
    expect(await admin.of(bookId)).toEqual([]);
  });

  it("refuse a place that does not fit the format", async () => {
    const { admin, addBook } = await setup();
    const bookId = await addBook("a.epub", first);
    for (const body of [
      { ...bookmark(bookId), locator: "12" },
      { ...bookmark(bookId), time: 1, duration: 2 },
      { bookId, format: "audio", locator: '{"title":"One","time":1}' },
    ]) {
      expect((await admin.put(body)).status).toBe(400);
    }
    expect((await admin.put(bookmark("nothing"))).status).toBe(404);
  });

  it("answer a device that has the list with unchanged", async () => {
    const { admin, addBook } = await setup();
    const bookId = await addBook("a.epub", first);
    const id = randomUUID();
    await admin.put(bookmark(bookId), id);
    const { hash, items } = (await admin.call("/marks")).body;
    expect(items).toHaveLength(1);
    expect((await admin.call(`/marks?known=${hash}`)).body).toEqual({
      hash,
      items: null,
    });
    await admin.call(`/marks/${id}`, "DELETE");
    expect((await admin.call(`/marks?known=${hash}`)).body.items).toEqual([]);
  });

  it("move with their text when the file is replaced", async () => {
    const { admin, addBook, attach } = await setup();
    const bookId = await addBook("a.epub", first);
    await admin.put(bookmark(bookId));
    await admin.put(bookmark(bookId, "he said"));
    await attach(
      bookId,
      "b.epub",
      epub(
        chapter("front.xhtml", "A new preface."),
        chapter("two.xhtml", "Intro. And the Spice must\nflow."),
      ),
    );
    const [moved, lost] = await admin.of(bookId);
    expect(moved.found).toBe(true);
    const locator = JSON.parse(moved.locator);
    expect(locator.href).toBe("OEBPS/two.xhtml");
    expect(locator.locations.progression).toBeGreaterThan(0);
    expect(locator.locations.totalProgression).toBeGreaterThan(
      locator.locations.progression / 2,
    );
    expect(locator.text.highlight).toBe("the spice must flow");
    expect(lost.found).toBe(false);
    expect(JSON.parse(lost.locator).href).toBe("OEBPS/one.xhtml");
  });

  it("are kept without a file and found in the next one", async () => {
    const { admin, addBook, attach, removeFile } = await setup();
    const bookId = await addBook("a.epub", first);
    await admin.put(bookmark(bookId));
    expect((await removeFile(bookId)).status).toBe(200);
    expect(await admin.of(bookId)).toEqual([
      expect.objectContaining({ fileId: null, format: "epub" }),
    ]);
    // Nothing but the bookmark keeps the book.
    expect((await admin.call(`/books/${bookId}`)).status).toBe(200);
    await attach(bookId, "b.epub", first);
    const [mark] = await admin.of(bookId);
    expect(mark.fileId).not.toBeNull();
    expect(mark.found).toBe(true);
  });

  it("keep a PDF's page when the file is replaced", async () => {
    const { admin, addBook, attach } = await setup();
    const bookId = await addBook("a.pdf", buildPdf("one"));
    await admin.put({ bookId, format: "pdf", locator: "11" });
    await attach(bookId, "b.pdf", buildPdf("two"));
    expect(await admin.of(bookId)).toEqual([
      expect.objectContaining({ locator: "11", found: true }),
    ]);
  });

  it("keep an audiobook's time only in a recording of the same length", async () => {
    const { admin, addBook, attach, fileId } = await setup();
    const bookId = await addBook("a.m4b", audio("book.m4b"));
    const tracks = (await admin.call(`/files/${await fileId(bookId)}/tracks`))
      .body.tracks;
    const duration = tracks.reduce(
      (sum: number, track: { duration: number }) => sum + track.duration,
      0,
    );
    const moment = {
      bookId,
      format: "audio",
      locator: '{"title":"One","time":1000}',
      time: 1000,
      duration,
    };
    await admin.put(moment);
    await admin.put({ ...moment, duration: duration + 60_000 });
    expect(
      (await admin.of(bookId)).map((m: { found: boolean }) => m.found),
    ).toEqual([true, false]);
    await attach(bookId, "b.mp3", audio("long.mp3"));
    expect(
      (await admin.of(bookId)).map((m: { found: boolean }) => m.found),
    ).toEqual([false, false]);
    await attach(bookId, "c.m4b", audio("book.m4b"));
    expect(
      (await admin.of(bookId)).map((m: { found: boolean }) => m.found),
    ).toEqual([true, false]);
  });
});
