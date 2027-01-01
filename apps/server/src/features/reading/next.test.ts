import { describe, expect, it } from "vitest";
import { addAudiobook, addEbook } from "../../test/books.ts";
import { testClock } from "../../test/clock.ts";
import { setup } from "./test-setup.ts";

type Next = {
  bookId: string;
  title: string;
  why: "series" | "want";
  position: number | null;
  wanted: boolean;
  locationPath: string[];
};

const day = "2026-12-30";

/** Dune, just read, and an empty shelf for what follows it. */
async function household() {
  const clock = testClock(Date.parse("2026-12-31T12:00:00Z"));
  const app = await setup(clock);
  const { call, addBook, finish } = app;
  const room = (await call("/locations", "POST", { name: "Living room" })).body;
  const shelf = (
    await call("/locations", "POST", { name: "Big shelf", parentId: room.id })
  ).body;
  const onShelf = { copy: { locationId: shelf.id } };
  /** With `{}` as its ownership the household only knows of the book. */
  const add = (title: string, ownership: object = onShelf) =>
    addBook({ title, ...ownership });
  const volume = (
    title: string,
    seriesPosition: number | null,
    ownership: object = onShelf,
  ) => addBook({ title, seriesName: "Dune", seriesPosition, ...ownership });
  /** Each later than the one before, so that it stands above it. */
  const want = async (
    bookId: string,
    by: Pick<typeof app, "setStatus"> = app,
  ) => {
    clock.advance(1000);
    await by.setStatus(bookId, "want");
  };
  const lend = async (bookId: string) => {
    const { copies } = (await call(`/books/${bookId}`)).body;
    await call("/loans/lent", "POST", {
      copyId: copies[0].id,
      contact: { name: "Lena" },
      startedOn: day,
    });
  };
  const next = async (bookId: string, by: Pick<typeof app, "call"> = app) => {
    const res = await by.call(`/reading/books/${bookId}/next`);
    expect(res.status).toBe(200);
    return res.body.items as Next[];
  };
  const titles = async (bookId: string, by?: Pick<typeof app, "call">) =>
    (await next(bookId, by)).map((item) => item.title);

  const dune = await volume("Dune", 1);
  await finish(dune, day);
  return {
    ...app,
    clock,
    shelf: shelf.id as string,
    add,
    volume,
    want,
    lend,
    next,
    titles,
    dune,
  };
}

/** With Messiah and Children on the shelf, and three more wanted books. */
async function trilogy() {
  const app = await household();
  const { add, volume, want } = app;
  const messiah = await volume("Dune Messiah", 2);
  const children = await volume("Children of Dune", 3);
  await want(messiah);
  for (const title of ["Ada", "Emma", "Momo"]) await want(await add(title));
  return { ...app, messiah, children };
}

describe("what could come next", () => {
  it("offers the next volume, then the other wanted books in their order", async () => {
    const { add, want, next, titles, call, dune, messiah } = await trilogy();

    const items = await next(dune);
    expect(items.map((item) => item.title)).toEqual([
      "Dune Messiah",
      "Momo",
      "Emma",
      "Ada",
    ]);
    expect(items[0]).toEqual({
      bookId: messiah,
      title: "Dune Messiah",
      authors: [],
      why: "series",
      position: 2,
      wanted: true,
      locationPath: ["Living room", "Big shelf"],
      ebook: false,
      audiobook: false,
      borrowed: false,
      coverUrl: null,
      thumbnailUrl: null,
    });
    expect(items[1]).toMatchObject({
      why: "want",
      position: null,
      wanted: true,
    });

    const [, momo, , ada] = items;
    await call(`/reading/books/${ada?.bookId}/want-place`, "PUT", {
      before: momo?.bookId,
    });
    await want(await add("Zoo"));
    expect(await titles(dune)).toEqual(["Dune Messiah", "Zoo", "Ada", "Momo"]);
  });

  it("goes on with the volume after the ones read or being read", async () => {
    const { finish, setStatus, next, dune, messiah, children } =
      await trilogy();
    await finish(messiah, day);
    expect((await next(dune))[0]).toMatchObject({
      bookId: children,
      why: "series",
      position: 3,
      wanted: false,
    });

    await setStatus(messiah, "reading", day);
    expect((await next(dune))[0]?.bookId).toBe(children);
    await setStatus(children, "reading", day);
    expect((await next(dune)).map((item) => item.why)).toEqual([
      "want",
      "want",
      "want",
    ]);
  });

  it("does not skip a volume that is out of reach", async () => {
    const { lend, call, titles, dune, messiah } = await trilogy();
    await lend(messiah);
    expect(await titles(dune)).toEqual(["Momo", "Emma", "Ada"]);

    await call(`/books/${messiah}/copies`, "POST", {});
    expect((await titles(dune))[0]).toBe("Dune Messiah");
  });

  it("goes on past a volume of which nothing is here, whoever wishes for it", async () => {
    const { volume, addMember, want, borrow, next, dune } = await household();
    const ben = await addMember("Ben", "ben@example.com");
    const children = await volume("Children of Dune", 3);
    const offered = await next(dune);
    expect(offered).toMatchObject([{ bookId: children, why: "series" }]);

    const messiah = await volume("Dune Messiah", 2, {});
    await want(messiah, ben);
    expect(await next(dune)).toEqual(offered);
    await want(messiah);
    expect(await next(dune)).toEqual(offered);
    borrow(await volume("Went back", 2.5, {}), "2026-10-20");
    expect(await next(dune)).toEqual(offered);
  });

  it("offers no volume after one that was borrowed, stopped and given back", async () => {
    const { volume, borrow, setStatus, titles, dune } = await household();
    const messiah = await volume("Dune Messiah", 2, {});
    borrow(messiah, "2026-10-20");
    await volume("Children of Dune", 3);
    await setStatus(messiah, "abandoned", day);
    expect(await titles(dune)).toEqual([]);
  });

  it("offers a later volume, with its number, when one between is not known at all", async () => {
    const { volume, next, dune } = await household();
    await volume("Children of Dune", 3);
    expect(await next(dune)).toMatchObject([
      { title: "Children of Dune", why: "series", position: 3 },
    ]);
  });

  it("offers a volume there only as an audiobook, as an e-book or borrowed", async () => {
    const { db, audiobookDir, ebookDir, volume, borrow, next, dune } =
      await household();
    const heard = await volume("Messiah to hear", 2, {});
    addAudiobook(db, audiobookDir, heard, "Messiah.m4b");
    expect(await next(dune)).toMatchObject([
      {
        bookId: heard,
        locationPath: [],
        ebook: false,
        audiobook: true,
        borrowed: false,
      },
    ]);

    const ebook = await volume("Messiah to read", 1.5, {});
    addEbook(db, ebookDir, ebook, "Messiah.epub");
    expect(await next(dune)).toMatchObject([
      { bookId: ebook, locationPath: [], ebook: true, audiobook: false },
    ]);

    const borrowed = await volume("Messiah from Lena", 1.25, {});
    borrow(borrowed);
    expect(await next(dune)).toMatchObject([
      { bookId: borrowed, locationPath: [], ebook: false, borrowed: true },
    ]);
  });

  it("names the place of the first copy that is at home", async () => {
    const { clock, volume, lend, call, shelf, next, dune } = await household();
    const messiah = await volume("Dune Messiah", 2, { copy: {} });
    clock.advance(1000);
    await call(`/books/${messiah}/copies`, "POST", { locationId: shelf });
    expect((await next(dune))[0]?.locationPath).toEqual([]);
    await lend(messiah);
    expect((await next(dune))[0]?.locationPath).toEqual([
      "Living room",
      "Big shelf",
    ]);
  });

  it("takes two editions as one volume", async () => {
    const { volume, lend, finish, next, titles, dune } = await household();
    const lent = await volume("A Messiah", 2);
    const here = await volume("B Messiah", 2);
    await volume("Children of Dune", 3);
    await lend(lent);
    expect((await next(dune)).map((item) => item.bookId)).toEqual([here]);

    await finish(lent, day);
    expect(await titles(dune)).toEqual(["Children of Dune"]);
  });

  it("offers the wanted one of two editions", async () => {
    const { volume, want, next, dune } = await household();
    await volume("A Messiah", 2);
    const wanted = await volume("B Messiah", 2);
    await want(wanted);
    expect(await next(dune)).toMatchObject([
      { bookId: wanted, why: "series", wanted: true },
    ]);
  });

  it("offers no other edition of the book or of the next volume", async () => {
    const { add, volume, addBook, want, titles, dune } = await household();
    await want(await volume("Dune, other edition", 1));
    expect(await titles(dune)).toEqual([]);

    await want(await volume("A Messiah", 2));
    await want(await volume("B Messiah", 2));
    expect(await titles(dune)).toEqual(["A Messiah"]);

    const elsewhere = { seriesName: "Earthsea", seriesPosition: 1, copy: {} };
    await want(await addBook({ title: "A Wizard of Earthsea", ...elsewhere }));
    await want(await volume("The Dune Companion", null));
    await want(await add("Momo"));
    expect(await titles(dune)).toEqual([
      "A Messiah",
      "Momo",
      "The Dune Companion",
      "A Wizard of Earthsea",
    ]);
  });

  it("offers no volume the person stopped, nor one after it", async () => {
    const { setStatus, titles, dune, messiah } = await trilogy();
    await setStatus(messiah, "abandoned", day);
    expect(await titles(dune)).toEqual(["Momo", "Emma", "Ada"]);
  });

  it("offers a book that is wanted again, though it was read", async () => {
    const { finish, want, next, dune, messiah, children } = await trilogy();
    await finish(messiah, day);
    await want(messiah);
    expect((await next(dune)).slice(0, 2)).toMatchObject([
      { bookId: children, why: "series", wanted: false },
      { bookId: messiah, why: "want", wanted: true },
    ]);
  });

  it("leaves books without a number out of the series", async () => {
    const { volume, titles, dune } = await household();
    const companion = await volume("The Dune Companion", null);
    expect(await titles(dune)).toEqual([]);
    await volume("Dune Messiah", 2);
    expect(await titles(companion)).toEqual([]);
  });

  it("leaves out wanted books that are out of reach, and the book itself", async () => {
    const { add, want, lend, titles, dune } = await household();
    const wished = await add("Wished", {});
    const lent = await add("Lent");
    for (const id of [wished, lent, dune]) await want(id);
    await lend(lent);
    expect(await titles(dune)).toEqual([]);
  });

  it("answers nothing for a book without a series when nothing is wanted", async () => {
    const { add, volume, next } = await household();
    await volume("Dune Messiah", 2);
    expect(await next(await add("Alone"))).toEqual([]);
  });

  it("knows only the person's own reading", async () => {
    const { add, addMember, want, finish, next, dune, messiah } =
      await trilogy();
    const ben = await addMember("Ben", "ben@example.com");
    const before = await next(dune);
    await want(await add("Zoo"), ben);
    await ben.finish(messiah, day);
    expect(await next(dune)).toEqual(before);

    await finish(messiah, day);
    expect(await next(dune, ben)).toMatchObject([
      { title: "Children of Dune", why: "series", wanted: false },
      { title: "Zoo", why: "want", wanted: true },
    ]);
  });

  it("answers 404 for an unknown book", async () => {
    const { call } = await setup();
    const res = await call("/reading/books/unknown/next");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("not_found");
  });
});
