import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { book, bookFile, reading, readingProgress } from "../../db/schema.ts";
import { clientToday as today } from "../../test/dates.ts";
import { setup } from "./test-setup.ts";

describe("reading lists", () => {
  it("splits want to read into within reach and the wishlist", async () => {
    const { addBook, setStatus, borrow, call } = await setup();
    const owned = await addBook({ title: "Owned", copy: {} });
    const borrowed = await addBook({ title: "Borrowed" });
    const returned = await addBook({ title: "Returned" });
    const wished = await addBook({ title: "Wished" });
    borrow(borrowed);
    borrow(returned, "2026-10-20");
    for (const book of [owned, borrowed, returned, wished]) {
      await setStatus(book, "want");
    }

    const within = (await call("/reading/want?reach=within")).body;
    expect(within.total).toBe(2);
    expect(
      within.items
        .map((i: { book: { title: string }; borrowedFrom: string | null }) => [
          i.book.title,
          i.borrowedFrom,
        ])
        .sort(),
    ).toEqual([
      ["Borrowed", "Lena"],
      ["Owned", null],
    ]);
    const wishlist = (await call("/reading/want?reach=wishlist")).body;
    expect(wishlist.total).toBe(2);
    expect(
      wishlist.items
        .map((i: { book: { title: string } }) => i.book.title)
        .sort(),
    ).toEqual(["Returned", "Wished"]);
  });

  it("says whether the book is on the user's wishlist", async () => {
    const { addBook, setStatus, borrow, call, state } = await setup();
    const wished = await addBook({ title: "Wished" });
    const borrowed = await addBook({ title: "Borrowed" });
    const reading = await addBook({ title: "Reading" });
    const untouched = await addBook({ title: "Untouched" });
    borrow(borrowed);
    for (const book of [wished, borrowed]) await setStatus(book, "want");
    await setStatus(reading, "reading");

    expect((await state(wished)).onWishlist).toBe(true);
    expect((await state(borrowed)).onWishlist).toBe(false);
    expect((await state(reading)).onWishlist).toBe(false);
    expect((await state(untouched)).onWishlist).toBe(false);

    await call(`/books/${wished}/copies`, "POST", {});
    expect((await state(wished)).onWishlist).toBe(false);
  });

  it("pages through finished reads of a year and the undated ones", async () => {
    const { addBook, finish, call } = await setup();
    for (const [title, date] of [
      ["A", "2026-01-05"],
      ["B", "2026-03-01"],
      ["C", "2026-02-11"],
      ["D", "2025-12-31"],
      ["E", null],
    ] as const) {
      await finish(await addBook({ title }), date);
    }

    const first = (await call("/reading/finished?year=2026&limit=2")).body;
    expect(first.total).toBe(3);
    const titles = (body: { items: { book: { title: string } }[] }) =>
      body.items.map((i) => i.book.title);
    expect(titles(first)).toEqual(["B", "C"]);
    const second = (
      await call(
        `/reading/finished?year=2026&limit=2&cursor=${first.nextCursor}`,
      )
    ).body;
    expect(titles(second)).toEqual(["A"]);
    expect(second.nextCursor).toBeNull();

    const undated = (await call("/reading/finished?year=undated")).body;
    expect(titles(undated)).toEqual(["E"]);
    expect(undated.items[0].inLibrary).toBe(false);
  });

  it("lists current and abandoned books with the page reached", async () => {
    const { addBook, setStatus, progress, call } = await setup();
    const now = await addBook({ title: "Now", pageCount: 300, copy: {} });
    const stopped = await addBook({ title: "Stopped", pageCount: 700 });
    await setStatus(now, "reading");
    await progress(now, "2026-11-01", 120);
    await setStatus(stopped, "reading");
    await progress(stopped, "2026-02-01", 148);
    await setStatus(stopped, "abandoned");

    expect((await call("/reading/current")).body.items).toMatchObject([
      { page: 120, inLibrary: true, book: { title: "Now", pageCount: 300 } },
    ]);
    const abandoned = (await call("/reading/abandoned")).body;
    expect(abandoned.total).toBe(1);
    expect(abandoned.items).toMatchObject([
      { page: 148, endedOn: today(), inLibrary: false },
    ]);
  });

  it("names the audiobook of each listed book", async () => {
    const { addBook, setStatus, call, db } = await setup();
    const heard = await addBook({ title: "Heard" });
    const read = await addBook({ title: "Read", copy: {} });
    const audio = db
      .insert(bookFile)
      .values({
        bookId: heard,
        format: "audio",
        path: "Heard",
        size: 1,
        sha256: "heard",
        uploadSha256: "heard",
      })
      .returning()
      .get();
    await setStatus(heard, "reading");
    await setStatus(read, "reading");

    const items = (await call("/reading/current")).body.items;
    expect(items).toMatchObject([
      { book: { title: "Read", audiobookFileId: null, audiobookOnly: false } },
      {
        book: {
          title: "Heard",
          audiobookFileId: audio.id,
          audiobookOnly: true,
        },
      },
    ]);
    await setStatus(heard, "want");
    expect((await call("/reading/want?reach=within")).body.items).toMatchObject(
      [{ book: { title: "Heard", audiobookFileId: audio.id } }],
    );
  });

  it("takes the latest entry of a day as the one further into the book", async () => {
    const { addBook, setStatus, call, db } = await setup();
    const id = await addBook({ title: "Heard", pageCount: 400 });
    db.update(book).set({ duration: 36_000_000 }).where(eq(book.id, id)).run();
    const readingId: string = (await setStatus(id, "reading")).body.current.id;
    db.insert(readingProgress)
      .values([
        { readingId, date: "2026-03-01", page: 120 },
        { readingId, date: "2026-03-01", time: 21_600_000 },
      ])
      .run();

    expect((await call(`/reading/books/${id}`)).body.current).toMatchObject({
      page: null,
      time: 21_600_000,
    });
    expect((await call("/reading/current")).body.items).toMatchObject([
      { page: null, time: 21_600_000, book: { duration: 36_000_000 } },
    ]);
  });
});

describe("edge cases", () => {
  it("paginates abandoned reads including rows where endedOn is null", async () => {
    const { addBook, setStatus, call, db } = await setup();
    const b1 = await addBook({ title: "Dated 1", copy: {} });
    const b2 = await addBook({ title: "Dated 2", copy: {} });
    const b3 = await addBook({ title: "Undated 1", copy: {} });
    const b4 = await addBook({ title: "Undated 2", copy: {} });
    await setStatus(b1, "abandoned", "2026-11-10");
    await setStatus(b2, "abandoned", "2026-11-15");
    await setStatus(b3, "abandoned", "2026-11-01");
    await setStatus(b4, "abandoned", "2026-11-02");
    db.update(reading)
      .set({ endedOn: null })
      .where(eq(reading.bookId, b3))
      .run();
    db.update(reading)
      .set({ endedOn: null })
      .where(eq(reading.bookId, b4))
      .run();

    const collected: string[] = [];
    let cursor: string | null = null;
    do {
      const url = cursor
        ? `/reading/abandoned?limit=1&cursor=${encodeURIComponent(cursor)}`
        : "/reading/abandoned?limit=1";
      const page = await call(url);
      expect(page.status).toBe(200);
      for (const item of page.body.items as { book: { id: string } }[]) {
        collected.push(item.book.id);
      }
      cursor = page.body.nextCursor as string | null;
    } while (cursor);

    expect(collected).toHaveLength(4);
    expect(collected.slice(0, 2)).toEqual([b2, b1]);
    expect(new Set(collected.slice(2))).toEqual(new Set([b3, b4]));
  });

  it("matches zero-padded years below 1000 in listFinished", async () => {
    const { addBook, finish, call } = await setup();
    const book = await addBook({ title: "Ancient", copy: {} });
    await finish(book, "0026-05-01");

    const res = await call("/reading/finished?year=26");
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].book.id).toBe(book);
  });
});
