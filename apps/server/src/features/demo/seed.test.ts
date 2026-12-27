import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { languages } from "@hootshelf/locales/web";
import { and, asc, desc, eq, isNotNull, like } from "drizzle-orm";
import { strFromU8, unzipSync } from "fflate";
import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import { demoFolder } from "../../config.ts";
import {
  audioChapter,
  audioTrack,
  book,
  bookFile,
  loan,
  location,
  mark,
  reading,
  readingGoal,
  readingPosition,
  readingProgress,
  series,
  user,
  wishMark,
} from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { audiobookMissing } from "../audiobooks/store.ts";
import { addDemoCovers } from "./covers.ts";
import { daysBetween, shiftDate } from "./dates.ts";
import { marks, readingPlaces } from "./ebook-places.ts";
import { audiobooks, ebooks, reviews } from "./household.ts";
import { seedDemo } from "./seed.ts";

const today = "2026-12-12";

async function seeded() {
  const t = createTestApp();
  const printed = await seedDemo(t, today);
  return { ...t, printed };
}

const jpeg = () =>
  sharp({
    create: { width: 8, height: 12, channels: 3, background: "#936" },
  })
    .jpeg()
    .toBuffer();

describe("demo seed", () => {
  it("shifts dates by whole days", () => {
    expect(shiftDate("2026-11-15", 26)).toBe("2026-12-11");
    expect(shiftDate("2026-12-30", 3)).toBe("2027-01-02");
    expect(shiftDate("2026-03-28", 2)).toBe("2026-03-30");
    expect(daysBetween("2026-11-16", "2026-12-12")).toBe(26);
  });

  it("creates the accounts, one of them an admin", async () => {
    const { request, signIn } = await seeded();
    const mara = await signIn("mara@example.com", "hootshelf");
    expect((await signIn("theo@example.com", "hootshelf")).res.status).toBe(
      200,
    );
    const res = await request("/api/v1/users", { token: mara.token ?? "" });
    const { items } = (await res.json()) as {
      items: { name: string; role: string }[];
    };
    expect(Object.fromEntries(items.map((u) => [u.name, u.role]))).toEqual({
      Mara: "admin",
      Ben: "member",
      Theo: "member",
      Léa: "member",
      Lucía: "member",
      Giulia: "member",
      Sanne: "member",
    });
  });

  it("has a person for each language, and leaves the admin's to the browser", async () => {
    const { db } = await seeded();
    const people = db
      .select({ role: user.role, language: user.language })
      .from(user)
      .all();
    expect(people.find((p) => p.role === "admin")?.language).toBeNull();
    expect(people.map((p) => p.language)).toEqual(
      expect.arrayContaining(Object.keys(languages)),
    );
  });

  it("fills the library", async () => {
    const { db } = await seeded();
    expect(await db.$count(book)).toBe(36);
    expect(await db.$count(bookFile)).toBe(7);
    expect(await db.$count(location)).toBe(5);
    expect(await db.$count(loan)).toBe(3);
    expect(await db.$count(book, eq(book.title, "A Christmas Carol"))).toBe(1);
  });

  it("gives every book a description, and every audiobook its narrators", async () => {
    const { db } = await seeded();
    const books = db.select().from(book).all();
    expect(books.filter((b) => !b.description).map((b) => b.title)).toEqual([]);
    expect(books.filter((b) => b.duration && !b.narrators?.length)).toEqual([]);
  });

  it("puts the books of a series in their order", async () => {
    const { db } = await seeded();
    const dune = db
      .select({ title: book.title })
      .from(book)
      .innerJoin(series, eq(series.id, book.seriesId))
      .where(eq(series.name, "Dune"))
      .orderBy(asc(book.seriesPosition))
      .all();
    expect(dune.map((b) => b.title)).toEqual(["Dune", "Dune Messiah"]);
  });

  it("adds the books over the months, each before anybody reads it", async () => {
    const { db } = await seeded();
    const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);
    const books = db.select().from(book).all();
    const days = new Map(books.map((b) => [b.id, dayOf(b.createdAt)]));
    expect(new Set(days.values()).size).toBeGreaterThan(10);
    expect([...days.values()].every((day) => day < today)).toBe(true);
    const early = db
      .select()
      .from(reading)
      .all()
      .filter((r) => {
        const first = r.startedOn ?? r.endedOn;
        return first !== null && first < (days.get(r.bookId) ?? "");
      });
    expect(early).toEqual([]);
  });

  it("has covers of its own for the e-books and audiobooks it names", async () => {
    const { db, paths } = await seeded();
    const named = [...ebooks, ...audiobooks].filter((b) => b.cover);
    expect(named).toHaveLength(5);
    const stored = db
      .select({ coverPath: book.coverPath })
      .from(book)
      .innerJoin(bookFile, eq(bookFile.bookId, book.id))
      .all();
    const sizes = await Promise.all(
      stored.map(async ({ coverPath }) => {
        const file = join(paths.coversDir, coverPath ?? "");
        return (await sharp(await readFile(file)).metadata()).width;
      }),
    );
    // The recordings' and EPUBs' own covers are never this wide.
    expect(
      sizes.filter((width) => width === 700 || width === 800),
    ).toHaveLength(named.length);
  });

  it("marks passages that are in the e-books", async () => {
    const plain = (text: string) => text.replace(/\s+/g, " ");
    for (const { book: file, locator } of marks) {
      const chapter = unzipSync(await readFile(join(demoFolder, file)))[
        locator.href
      ];
      const text = strFromU8(chapter ?? new Uint8Array())
        .replace(/<[^>]+>/g, "")
        .replaceAll("&amp;", "&");
      expect(plain(text)).toContain(plain(locator.text.highlight));
    }
  });

  it("has people reading e-books, with highlights the others see", async () => {
    const { db, request, signIn } = await seeded();
    expect(await db.$count(readingPosition)).toBe(readingPlaces.length + 1);
    expect(await db.$count(mark)).toBe(marks.length);
    const token = (await signIn("mara@example.com", "hootshelf")).token ?? "";
    const holmes = db
      .select({ id: book.id })
      .from(book)
      .where(eq(book.title, "The Adventures of Sherlock Holmes"))
      .get();
    const res = await request(`/api/v1/marks/shared?bookId=${holmes?.id}`, {
      token,
    });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("You see, but you do not observe.");
  });

  it("has wishes of several people, one of them taken", async () => {
    const { db, request, signIn } = await seeded();
    const token = (await signIn("mara@example.com", "hootshelf")).token ?? "";
    const res = await request("/api/v1/reading/household/wishlists", { token });
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain("Project Hail Mary");
    expect(text).toContain("Krabat");
    expect(await db.$count(wishMark)).toBe(1);
  });

  it("sets reading goals for the year of the day it is moved to", async () => {
    const { db } = await seeded();
    const goals = db
      .select({
        name: user.name,
        year: readingGoal.year,
        books: readingGoal.books,
        pages: readingGoal.pages,
      })
      .from(readingGoal)
      .innerJoin(user, eq(user.id, readingGoal.userId))
      .orderBy(asc(user.name))
      .all();
    expect(goals).toEqual([
      { name: "Ben", year: 2026, books: 8, pages: null },
      { name: "Mara", year: 2026, books: 16, pages: 6500 },
    ]);
  });

  it("seeds chaptered single-file and multi-file audiobooks", async () => {
    const { db, audiobookDir, paths } = await seeded();
    const audioFiles = db
      .select()
      .from(bookFile)
      .where(eq(bookFile.format, "audio"))
      .all();
    expect(audioFiles).toHaveLength(2);

    const byTitle = new Map(
      audioFiles.map((file) => {
        const row = db
          .select()
          .from(book)
          .where(eq(book.id, file.bookId))
          .get();
        const tracks = db
          .select()
          .from(audioTrack)
          .where(eq(audioTrack.fileId, file.id))
          .orderBy(asc(audioTrack.position))
          .all();
        const chapters = db
          .select()
          .from(audioChapter)
          .where(eq(audioChapter.fileId, file.id))
          .orderBy(asc(audioChapter.position))
          .all();
        return [row?.title ?? "", { row, tracks, chapters }];
      }),
    );

    const m4b = byTitle.get("Aesop's Fables");
    expect(m4b).toBeDefined();
    expect(m4b?.tracks).toHaveLength(1);
    expect(m4b?.chapters).toHaveLength(9);
    expect(m4b?.row?.duration).toBeGreaterThan(0);
    expect(m4b?.row?.coverPath).toBeTruthy();
    expect(
      m4b?.chapters.every(
        (ch, i) => i === 0 || ch.start > (m4b.chapters[i - 1]?.start ?? -1),
      ),
    ).toBe(true);
    expect(audiobookMissing(audiobookDir, m4b?.tracks ?? [])).toBe(false);

    const multi = byTitle.get("Fairy Tales and Stories");
    expect(multi).toBeDefined();
    expect(multi?.tracks).toHaveLength(3);
    expect(multi?.chapters).toHaveLength(3);
    expect(multi?.row?.duration).toBeGreaterThan(0);
    expect(multi?.row?.coverPath).toBeTruthy();
    expect(
      multi?.chapters.every(
        (ch, i) => i === 0 || ch.start > (multi.chapters[i - 1]?.start ?? -1),
      ),
    ).toBe(true);
    expect(audiobookMissing(audiobookDir, multi?.tracks ?? [])).toBe(false);

    const leftover = await readdir(paths.uploadsDir).catch(() => []);
    expect(leftover).toEqual([]);
  });

  it("has a transcript for one of its audiobooks", async () => {
    const { db, audiobookDir, request, signIn } = await seeded();
    const token = (await signIn("ben@example.com", "hootshelf")).token ?? "";
    const files = db
      .select({ id: bookFile.id, path: bookFile.path, title: book.title })
      .from(bookFile)
      .innerJoin(book, eq(book.id, bookFile.bookId))
      .where(eq(bookFile.format, "audio"))
      .orderBy(asc(book.title))
      .all();
    const transcripts = await Promise.all(
      files.map(async ({ id, title }) => {
        const res = await request(`/api/v1/files/${id}/transcript`, { token });
        const { transcript } = (await res.json()) as { transcript: unknown };
        return { title, transcript };
      }),
    );
    expect(transcripts).toEqual([
      {
        title: "Aesop's Fables",
        transcript: expect.objectContaining({
          lines: 130,
          until: null,
          hasCopies: true,
        }),
      },
      { title: "Fairy Tales and Stories", transcript: null },
    ]);
    const aesop = files[0]?.path ?? "";
    expect(aesop).toMatch(/\.m4b$/);
    expect(
      await readFile(join(audiobookDir, aesop.replace(/m4b$/, "vtt")), "utf8"),
    ).toContain("the daughter of a king of Athens");
  });

  it("moves the dates to the reset day", async () => {
    const { db } = await seeded();
    const progress = db
      .select({ date: readingProgress.date })
      .from(readingProgress)
      .innerJoin(reading, eq(reading.id, readingProgress.readingId))
      .innerJoin(book, eq(book.id, reading.bookId))
      .where(and(eq(book.title, "Dune"), eq(reading.status, "reading")))
      .orderBy(desc(readingProgress.date))
      .get();
    expect(progress?.date).toBe("2026-12-11");
    const hitchhiker = db
      .select({ id: reading.id })
      .from(reading)
      .innerJoin(book, eq(book.id, reading.bookId))
      .where(
        and(
          like(book.title, "The Hitchhiker%"),
          eq(reading.endedOn, "2026-12-01"),
        ),
      )
      .get();
    expect(hitchhiker).toBeDefined();
    const martian = db
      .select({ startedOn: loan.startedOn })
      .from(loan)
      .innerJoin(book, eq(book.id, loan.bookId))
      .where(eq(book.title, "The Martian"))
      .get();
    expect(martian?.startedOn).toBe("2026-11-13");
  });

  it("has Mara halfway through an audiobook, with a saved place", async () => {
    const { request, signIn } = await seeded();
    const token = (await signIn("mara@example.com", "hootshelf")).token ?? "";
    const res = await request("/api/v1/reading/current", { token });
    const { items } = (await res.json()) as {
      items: {
        page: number | null;
        time: number | null;
        book: {
          title: string;
          duration: number | null;
          audiobookFileId: string | null;
        };
      }[];
    };
    const aesop = items.find((i) => i.book.title === "Aesop's Fables");
    const duration = aesop?.book.duration ?? 0;
    expect(aesop?.page).toBeNull();
    expect(aesop?.time).toBeGreaterThan(duration * 0.4);
    expect(aesop?.time).toBeLessThan(duration * 0.6);

    const place = await request(
      `/api/v1/reading/positions/${aesop?.book.audiobookFileId}`,
      { token },
    );
    expect(place.status).toBe(200);
    const position = (await place.json()) as {
      locator: string;
      fraction: number;
    };
    expect(position.locator).toBe(String(aesop?.time));
    expect(position.fraction).toBeCloseTo((aesop?.time ?? 0) / duration);
  });

  it("has Ben finish an audiobook earlier in the year", async () => {
    const { db, request, signIn } = await seeded();
    const token = (await signIn("ben@example.com", "hootshelf")).token ?? "";
    const ben = db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, "ben@example.com"))
      .get();
    const res = await request(
      `/api/v1/statistics?userId=${ben?.id}&year=2026&today=${today}`,
      { token },
    );
    expect(res.status).toBe(200);
    const { timeListened } = (await res.json()) as { timeListened: number };
    expect(timeListened).toBeGreaterThan(0);
  });

  it("rates the finished books it names, some with a note", async () => {
    const { db } = await seeded();
    const rated = db
      .select({ rating: reading.rating, note: reading.note })
      .from(reading)
      .where(isNotNull(reading.rating))
      .all();
    const named = Object.values(reviews).flatMap((r) => Object.values(r));
    expect(rated).toHaveLength(named.length);
    expect(rated.filter((r) => r.note).length).toBe(
      named.filter((r) => r.note).length,
    );
  });

  it("returns the printed books for covers", async () => {
    const { printed } = await seeded();
    expect(printed).toHaveLength(29);
    expect(printed.every((p) => p.isbn.length === 13)).toBe(true);
  });

  describe("covers", () => {
    async function oneBook() {
      const { db, paths, config } = await seeded();
      const row = db.select().from(book).where(eq(book.title, "Dune")).get();
      const cache = join(paths.demoCacheDir, "covers");
      return { db, paths, config, bookId: row?.id ?? "", cache };
    }
    const coverOf = (
      db: Awaited<ReturnType<typeof seeded>>["db"],
      id: string,
    ) => db.select().from(book).where(eq(book.id, id)).get()?.coverPath;

    it("uses a cached cover without asking the catalogues", async () => {
      const { db, paths, config, bookId, cache } = await oneBook();
      const { mkdir, writeFile } = await import("node:fs/promises");
      await mkdir(cache, { recursive: true });
      await writeFile(join(cache, "9780441172719"), await jpeg());
      const spy = vi.fn(async () => "not_found");
      await addDemoCovers(
        db,
        paths,
        config.catalogues,
        [{ bookId, isbn: "9780441172719" }],
        spy,
      );
      expect(coverOf(db, bookId)).toBeTruthy();
      expect(spy).not.toHaveBeenCalled();
    });

    it("keeps a fetched cover in the cache", async () => {
      const { db, paths, config, bookId, cache } = await oneBook();
      const image = await jpeg();
      await addDemoCovers(
        db,
        paths,
        config.catalogues,
        [{ bookId, isbn: "9780441172719" }],
        async () => image,
      );
      expect(existsSync(join(cache, "9780441172719"))).toBe(true);
      expect(coverOf(db, bookId)).toBeTruthy();
    });

    it("drops a cached cover that cannot be read", async () => {
      const { db, paths, config, bookId, cache } = await oneBook();
      const { mkdir, writeFile } = await import("node:fs/promises");
      await mkdir(cache, { recursive: true });
      const file = join(cache, "9780441172719");
      await writeFile(file, "not an image");
      const spy = vi.fn(async () => "not_found");
      await addDemoCovers(
        db,
        paths,
        config.catalogues,
        [{ bookId, isbn: "9780441172719" }],
        spy,
      );
      expect(coverOf(db, bookId)).toBeNull();
      expect(existsSync(file)).toBe(false);
      expect(spy).not.toHaveBeenCalled();
    });

    it("leaves the book without a cover when the lookup fails", async () => {
      const { db, paths, config, bookId } = await oneBook();
      await addDemoCovers(
        db,
        paths,
        config.catalogues,
        [{ bookId, isbn: "9780441172719" }],
        async () => "not_found",
      );
      expect(coverOf(db, bookId)).toBeNull();
    });

    it("names the books without a cover in one line per reason", async () => {
      const { db, paths, config, bookId } = await oneBook();
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      await addDemoCovers(
        db,
        paths,
        config.catalogues,
        ["1", "2", "3"].map((isbn) => ({ bookId, isbn })),
        async (isbn) => (isbn === "2" ? "no cover" : "not_found"),
      );
      expect(warn.mock.calls).toEqual([
        ["No demo cover for 1, 3: not_found"],
        ["No demo cover for 2: no cover"],
      ]);
      warn.mockRestore();
    });
  });
});
