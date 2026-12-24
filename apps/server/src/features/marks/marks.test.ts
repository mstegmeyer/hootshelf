import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createTestApp } from "../../test/app.ts";
import { buildEpub, buildPdf } from "../../test/epub.ts";
import { recountMarks } from "./recount.ts";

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
  return { app, admin, addBook, attach, fileId, removeFile, addMember };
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
    locations: { progression: 0, totalProgression: 0, byText: true },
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

  it("saved by an older app are counted by the text at the start", async () => {
    const { app, admin, addBook } = await setup();
    const words = "And the spice must flow, he said.";
    const bookId = await addBook(
      "a.epub",
      epub(chapter("one.xhtml", words), chapter("two.xhtml", words)),
    );
    const at = (href: string, highlight: string) =>
      JSON.stringify({
        ...JSON.parse(place(href, highlight)),
        locations: { progression: 0.9, totalProgression: 0.95 },
      });
    const sent = [
      at("two.xhtml", "the spice must flow"),
      at("two.xhtml", ""),
      at("gone.xhtml", "the spice must flow"),
    ];
    for (const locator of sent) {
      await admin.put({ ...bookmark(bookId), locator });
    }
    await recountMarks(app.db, app.paths);
    const [quoted, textless, unknown] = (await admin.of(bookId)).map(
      (mark: { locator: string }) => JSON.parse(mark.locator),
    );
    const share = words.indexOf("the spice") / words.length;
    expect(quoted.locations.progression).toBeCloseTo(share);
    expect(quoted.locations.totalProgression).toBeCloseTo(0.5 + share / 2);
    expect(quoted.text.highlight).toBe("the spice must flow");
    expect(textless.locations.progression).toBe(0.9);
    expect(textless.locations.totalProgression).toBeCloseTo(0.95);
    expect(textless.locations.byText).toBe(true);
    expect(JSON.stringify(unknown)).toBe(sent[2]);
  });

  it("are counted by the text when an older app sends them", async () => {
    const { admin, addBook } = await setup();
    const bookId = await addBook("a.epub", first);
    const older = JSON.parse(place("one.xhtml", "the spice must flow"));
    older.locations = { progression: 0.9, totalProgression: 0.9 };
    await admin.put({ ...bookmark(bookId), locator: JSON.stringify(older) });
    await vi.waitFor(async () => {
      const [mark] = await admin.of(bookId);
      expect(JSON.parse(mark.locator).locations.byText).toBe(true);
    });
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

const highlight = (bookId: string, passage = "the spice must flow") => ({
  ...bookmark(bookId, passage),
  kind: "highlight",
  colour: "yellow",
});

async function household() {
  const context = await setup();
  const bookId = await context.addBook("a.epub", first);
  const member = await context.addMember();
  const id = randomUUID();
  await context.admin.put({ ...highlight(bookId), note: "Mine" }, id);
  const shared = async (query = "") =>
    (await member.call(`/marks/shared${query}`)).body;
  return { ...context, bookId, member, id, shared };
}

describe("highlights", () => {
  it("stay out of the lists an app that only knows bookmarks asks for", async () => {
    const { admin, bookId, id } = await household();
    await admin.put(bookmark(bookId, "he said"));
    for (const path of ["/marks", `/books/${bookId}/marks`]) {
      expect((await admin.call(path)).body.items).toEqual([
        expect.objectContaining({ kind: "bookmark" }),
      ]);
      expect(
        (await admin.call(`${path}?highlights=true`)).body.items,
      ).toContainEqual(
        expect.objectContaining({
          id,
          kind: "highlight",
          colour: "yellow",
          shared: false,
          note: "Mine",
        }),
      );
    }
  });

  it("are nobody else's to read, change or remove until shared", async () => {
    const { admin, member, bookId, id, shared } = await household();
    expect(await shared()).toMatchObject({ items: [] });
    expect((await member.call("/marks?highlights=true")).body.items).toEqual(
      [],
    );
    for (const body of [
      highlight(bookId),
      { ...highlight(bookId), shared: true },
      bookmark(bookId),
    ]) {
      expect((await member.put(body, id)).status).toBe(404);
    }
    await member.call(`/marks/${id}`, "DELETE");
    expect(
      (await admin.call("/marks?highlights=true")).body.items,
    ).toMatchObject([{ id, note: "Mine", shared: false }]);
    expect((await shared()).items).toEqual([]);
  });

  it("show the passage, note and name once shared, until taken back", async () => {
    const { admin, member, bookId, id, shared } = await household();
    await admin.put(highlight(bookId, "he said"));
    await admin.put({ ...highlight(bookId), shared: true }, id);
    const list = await shared(`?bookId=${bookId}`);
    expect(list.items).toEqual([
      {
        id,
        userId: expect.any(String),
        userName: "Admin",
        bookId,
        colour: "yellow",
        passage: "the spice must flow",
        chapter: "One",
        note: "Mine",
      },
    ]);
    expect(await shared(`?bookId=${bookId}&known=${list.hash}`)).toEqual({
      hash: list.hash,
      items: null,
    });
    expect((await shared("?bookId=other")).items).toEqual([]);
    expect((await admin.call("/marks/shared")).body.items).toEqual([]);
    expect((await member.put(highlight(bookId), id)).status).toBe(404);

    // A new note alone does not end it.
    await admin.put({ ...highlight(bookId), note: "Ours" }, id);
    expect((await shared()).items).toMatchObject([{ note: "Ours" }]);

    await admin.put({ ...highlight(bookId), shared: false }, id);
    expect((await shared(`?known=${list.hash}`)).items).toEqual([]);
  });

  it("are no longer seen once removed, or their owner is", async () => {
    const { admin, member, bookId, id, shared } = await household();
    await admin.put({ ...highlight(bookId), shared: true }, id);
    await admin.call(`/marks/${id}`, "DELETE");
    expect((await shared()).items).toEqual([]);

    const theirs = randomUUID();
    await member.put({ ...highlight(bookId), shared: true }, theirs);
    const seen = (await admin.call("/marks/shared")).body.items;
    expect(seen).toMatchObject([{ id: theirs, userName: "Member" }]);
    expect(
      (await admin.call(`/users/${seen[0].userId}`, "DELETE")).status,
    ).toBe(204);
    expect((await admin.call("/marks/shared")).body.items).toEqual([]);
  });

  it("change their colour, and only they are shared", async () => {
    const { admin, bookId, id } = await household();
    await admin.put({ ...highlight(bookId), colour: "pink" }, id);
    expect(
      (await admin.call("/marks?highlights=true")).body.items,
    ).toMatchObject([{ colour: "pink", note: "Mine" }]);
    const bookmarkId = randomUUID();
    await admin.put(bookmark(bookId), bookmarkId);
    await admin.put(
      { ...highlight(bookId), colour: "blue", shared: true },
      bookmarkId,
    );
    expect((await admin.call("/marks")).body.items).toMatchObject([
      { id: bookmarkId, kind: "bookmark", colour: null, shared: false },
    ]);
  });

  it("are passages of an EPUB with a colour", async () => {
    const { admin, bookId } = await household();
    for (const body of [
      { ...highlight(bookId), colour: undefined },
      { ...highlight(bookId), colour: "red" },
      { ...highlight(bookId), format: "pdf", locator: "1" },
      highlight(bookId, ""),
      { ...bookmark(bookId), colour: "yellow" },
      { ...bookmark(bookId), shared: true },
    ]) {
      expect((await admin.put(body)).status).toBe(400);
    }
  });

  it("look for a short passage in another file only with the text around it", async () => {
    const { admin, attach, bookId } = await household();
    const short = (kind: "bookmark" | "highlight") => ({
      ...(kind === "highlight" ? highlight(bookId) : bookmark(bookId)),
      locator: JSON.stringify({
        href: "OEBPS/one.xhtml",
        type: "application/xhtml+xml",
        locations: { progression: 0 },
        text: { before: "And the ", highlight: "spice", after: " must flow" },
      }),
    });
    const [highlighted, marked] = [randomUUID(), randomUUID()];
    await admin.put(short("highlight"), highlighted);
    await admin.put(short("bookmark"), marked);
    const found = async (id: string) =>
      (await admin.call("/marks?highlights=true")).body.items.find(
        (mark: { id: string }) => mark.id === id,
      ).found;
    await attach(
      bookId,
      "b.epub",
      epub(chapter("two.xhtml", "A spice rack stood there.")),
    );
    expect(await found(highlighted)).toBe(false);
    expect(await found(marked)).toBe(true);
    await attach(
      bookId,
      "c.epub",
      epub(chapter("two.xhtml", "And the spice must flow on.")),
    );
    expect(await found(highlighted)).toBe(true);
  });

  it("move with their text, stay shared, and keep it without a file", async () => {
    const { admin, attach, removeFile, bookId, id, shared } = await household();
    await admin.put({ ...highlight(bookId), shared: true }, id);
    await admin.put(highlight(bookId, "he said"));
    await attach(
      bookId,
      "b.epub",
      epub(chapter("two.xhtml", "And the spice\nmust flow.")),
    );
    const mine = async () =>
      (await admin.call("/marks?highlights=true")).body.items;
    expect(await mine()).toMatchObject([
      { found: true, shared: true },
      { found: false },
    ]);
    await removeFile(bookId);
    expect(await mine()).toHaveLength(2);
    expect((await shared()).items).toMatchObject([
      { passage: "the spice must flow", note: "Mine" },
    ]);
  });
});
