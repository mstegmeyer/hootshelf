import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { toneOf } from "@hootshelf/core";
import { eq } from "drizzle-orm";
import sharp, { type Color } from "sharp";
import { describe, expect, it, vi } from "vitest";
import { book, copy, reading } from "../../db/schema.ts";
import { fillCoverTonesOnce, removeCover, saveCover } from "./covers.ts";
import { createMatcher } from "./matches.ts";
import { setup } from "./test-setup.ts";

const red = "#c81e1e";
const blue = "#2846a0";

const plain = (background: Color) =>
  sharp({ create: { width: 400, height: 600, channels: 4, background } });

const picture = (colour: Color) => plain(colour).png().toBuffer();

/** Black and white stripes, which one channel read as three would colour. */
const greyJpeg = () =>
  sharp(
    Uint8Array.from({ length: 320 * 480 }, (_, at) =>
      Math.floor((at % 320) / 8) % 3 ? 0 : 255,
    ),
    { raw: { width: 320, height: 480, channels: 1 } },
  )
    .toColourspace("b-w")
    .jpeg()
    .toBuffer();

async function covers() {
  const app = await setup();
  const { db, paths, call, addBook } = app;
  const save = (id: string, image: Uint8Array) =>
    saveCover(db, paths, id, image);
  const toneOfBook = (id: string) =>
    db
      .select({ coverTone: book.coverTone })
      .from(book)
      .where(eq(book.id, id))
      .get()?.coverTone;
  const forgetTones = () => db.update(book).set({ coverTone: null }).run();
  const fill = () => fillCoverTonesOnce(db, paths);
  const thumbnailOf = async (id: string): Promise<string> =>
    (await call(`/books/${id}`)).body.thumbnailUrl;
  const thumbnailFile = (coverPath: string) =>
    join(paths.coversDir, coverPath.replace(".jpg", "-thumb.jpg"));
  const breakThumbnail = (coverPath: string) =>
    writeFileSync(thumbnailFile(coverPath), "no image");
  const { id } = await addBook({ title: "Dune" });
  return {
    ...app,
    id,
    save,
    toneOfBook,
    forgetTones,
    fill,
    thumbnailOf,
    thumbnailFile,
    breakThumbnail,
  };
}

/** Red, green and blue of `#rrggbb`. */
const channels = (tone = "") =>
  [1, 3, 5].map((at) => Number.parseInt(tone.slice(at, at + 2), 16));

function expectRed(tone: string | null | undefined) {
  const [r = 0, g = 255, b = 255] = channels(tone ?? "");
  expect(r, `${tone}`).toBeGreaterThan(180);
  expect(Math.max(g, b), `${tone}`).toBeLessThan(60);
}

describe("a cover's tone", () => {
  it("is red for a red cover and follows each new one", async () => {
    const { db, paths, id, save, toneOfBook } = await covers();
    await save(id, await picture(red));
    expectRed(toneOfBook(id));

    await save(id, await picture(blue));
    const [r = 255, , b = 0] = channels(toneOfBook(id) ?? "");
    expect(b).toBeGreaterThan(r + 80);

    await save(id, await picture("white"));
    expect(toneOfBook(id)).toBeNull();

    await save(id, await picture(red));
    await removeCover(db, paths, id);
    expect(toneOfBook(id)).toBeNull();
  });

  it("is none for a grey JPEG with a single channel", async () => {
    const { id, save, toneOfBook } = await covers();
    const image = await greyJpeg();
    expect((await sharp(image).metadata()).channels).toBe(1);
    await save(id, image);
    expect(toneOfBook(id)).toBeNull();
  });

  it("is the colour that shows in a PNG with transparency", async () => {
    const { id, save, toneOfBook } = await covers();
    const halfRed = await plain("transparent")
      .composite([
        { input: await plain(red).resize(400, 300).png().toBuffer() },
      ])
      .png()
      .toBuffer();
    expect((await sharp(halfRed).metadata()).hasAlpha).toBe(true);
    await save(id, halfRed);
    expectRed(toneOfBook(id));
  });

  it("stands at the end of the cover's addresses, which may be kept for good", async () => {
    const { call, request, token, id, save, toneOfBook } = await covers();
    const coverPath = await save(id, await picture(red));
    const { coverUrl, thumbnailUrl } = (await call(`/books/${id}`)).body;
    const query = `v=${coverPath}&c=${toneOfBook(id)?.slice(1)}`;
    expect(coverUrl).toBe(`/api/v1/books/${id}/cover?${query}`);
    expect(thumbnailUrl).toBe(`/api/v1/books/${id}/cover?size=thumb&${query}`);
    expect(toneOf(thumbnailUrl)).toBe(toneOfBook(id));
    for (const address of [coverUrl, thumbnailUrl]) {
      const res = await request(address, { token });
      expect(res.headers.get("cache-control")).toBe(
        "private, max-age=31536000, immutable",
      );
    }

    await save(id, await picture("white"));
    expect((await call(`/books/${id}`)).body.thumbnailUrl).not.toContain("&c=");
  });

  it("is in the addresses of every list, so that a browser loads a cover once", async () => {
    const { db, call, addBook, read, lend, id, save, thumbnailOf } =
      await covers();
    const ben = (
      await call("/users", "POST", {
        name: "Ben",
        email: "ben@example.com",
        password: "password123",
      })
    ).body;
    read(id, "reading");
    const lent = await addBook({ title: "Emma" });
    lend(lent.id, lent.copies[0]?.id ?? "");
    const wish = { title: "Momo", wantToRead: true };
    const wished = (await call("/books", "POST", wish)).body;
    db.update(reading)
      .set({ userId: ben.id })
      .where(eq(reading.bookId, wished.id))
      .run();
    db.insert(reading)
      .values([
        { userId: ben.id, bookId: id, status: "reading" },
        { userId: ben.id, bookId: id, status: "read", endedOn: "2026-03-01" },
      ])
      .run();
    const thumbnails: string[] = [];
    for (const bookId of [id, lent.id, wished.id]) {
      await save(bookId, await picture(red));
      thumbnails.push(await thumbnailOf(bookId));
    }
    expect(thumbnails.map(toneOf)).not.toContain(null);

    const expectThumbnails = (answer: unknown, from: string) => {
      const shown = JSON.stringify(answer).match(/[^"]+\?size=thumb[^"]*/g);
      expect(shown, from).not.toBeNull();
      expect(thumbnails, from).toEqual(expect.arrayContaining(shown ?? []));
    };
    for (const path of [
      "/books",
      "/books/shelves",
      "/reading/current",
      "/reading/household/current",
      "/reading/household/activity",
      "/reading/household/wishlists",
      "/statistics/finished?year=2026",
      "/loans/lent",
    ]) {
      expectThumbnails((await call(path)).body, path);
    }
    const dune = { title: "Dune", authors: [], isbns: [] };
    expectThumbnails(createMatcher(db, ben.id)(dune), "matches");
  });
});

describe("filling the tones of older covers", () => {
  it("takes them from the thumbnails and leaves the books as they were", async () => {
    const { db, id, save, toneOfBook, forgetTones, fill, addBook } =
      await covers();
    const other = await addBook({ title: "Emma" });
    await save(id, await picture(red));
    await save(other.id, await picture(blue));
    const tones = [toneOfBook(id), toneOfBook(other.id)];
    forgetTones();
    db.update(book).set({ updatedAt: 1000 }).run();

    await fill();
    expect([toneOfBook(id), toneOfBook(other.id)]).toEqual(tones);
    expect(db.select({ updatedAt: book.updatedAt }).from(book).all()).toEqual([
      { updatedAt: 1000 },
      { updatedAt: 1000 },
    ]);
  });

  it("skips a cover that cannot be read and runs only once", async () => {
    const { id, save, toneOfBook, forgetTones, fill, addBook, breakThumbnail } =
      await covers();
    const broken = await addBook({ title: "Emma" });
    breakThumbnail(await save(broken.id, await picture(blue)));
    await save(id, await picture(red));
    forgetTones();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await fill();
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
    expect(toneOfBook(broken.id)).toBeNull();
    expectRed(toneOfBook(id));

    forgetTones();
    await fill();
    expect(toneOfBook(id)).toBeNull();
  });

  it("goes on after a stop with the covers still without a tone", async () => {
    const { db, id, save, toneOfBook, forgetTones, fill, addBook } =
      await covers();
    const other = await addBook({ title: "Emma" });
    await save(id, await picture(red));
    await save(other.id, await picture(red));
    forgetTones();
    const { update } = db;
    let written = 0;
    db.update = ((table: typeof book) => {
      if (++written > 1) throw new Error("The database is closed");
      return update.call(db, table);
    }) as typeof update;
    await expect(fill()).rejects.toThrow("closed");
    db.update = update;
    const tones = () => [toneOfBook(id), toneOfBook(other.id)];
    expect(tones().filter(Boolean)).toHaveLength(1);

    await fill();
    tones().forEach(expectRed);
  });

  it("leaves a cover alone that is replaced meanwhile", async () => {
    const { db, id, save, toneOfBook, forgetTones, fill } = await covers();
    await save(id, await picture(red));
    forgetTones();
    const filling = fill();
    const white = { coverPath: "white.jpg", coverTone: null };
    db.update(book).set(white).run();
    await filling;
    expect(toneOfBook(id)).toBeNull();
  });

  it("says nothing about covers that went before their turn", async () => {
    const { db, id, save, forgetTones, fill, addBook, thumbnailFile } =
      await covers();
    const deleted = await addBook({ title: "Emma" });
    const paths = [
      await save(id, await picture(red)),
      await save(deleted.id, await picture(red)),
    ];
    forgetTones();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const filling = fill();
    db.update(book)
      .set({ coverPath: "white.jpg" })
      .where(eq(book.id, id))
      .run();
    db.delete(copy).where(eq(copy.bookId, deleted.id)).run();
    db.delete(book).where(eq(book.id, deleted.id)).run();
    for (const path of paths) rmSync(thumbnailFile(path));
    await filling;
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("tries again at the next start when it could read none of them", async () => {
    const { id, save, toneOfBook, forgetTones, fill, ...app } = await covers();
    const other = await app.addBook({ title: "Emma" });
    app.breakThumbnail(await save(other.id, await picture(blue)));
    const coverPath = await save(id, await picture(red));
    const thumbnail = readFileSync(app.thumbnailFile(coverPath));
    app.breakThumbnail(coverPath);
    forgetTones();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await fill();
    expect(warn.mock.calls).toEqual([[expect.stringContaining("(2)")]]);
    expect(toneOfBook(id)).toBeNull();

    writeFileSync(app.thumbnailFile(coverPath), thumbnail);
    await fill();
    warn.mockRestore();
    expectRed(toneOfBook(id));
  });
});
