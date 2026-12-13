import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { and, desc, eq, like } from "drizzle-orm";
import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import {
  book,
  bookFile,
  loan,
  location,
  reading,
  readingProgress,
} from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { addDemoCovers } from "./covers.ts";
import { daysBetween, shiftDate } from "./dates.ts";
import { seedDemo } from "./seed.ts";

const today = "2026-12-12";

async function seeded() {
  const t = createTestApp();
  const printed = await seedDemo(
    t.db,
    t.auth,
    { ebookDir: t.ebookDir, audiobookDir: t.audiobookDir },
    today,
  );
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

  it("creates the three accounts", async () => {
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
    });
  });

  it("fills the library", async () => {
    const { db } = await seeded();
    expect(await db.$count(book)).toBe(31);
    expect(await db.$count(bookFile)).toBe(5);
    expect(await db.$count(location)).toBe(5);
    expect(await db.$count(loan)).toBe(3);
    expect(await db.$count(book, eq(book.title, "A Christmas Carol"))).toBe(1);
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

  it("returns the printed books for covers", async () => {
    const { printed } = await seeded();
    expect(printed).toHaveLength(26);
    expect(printed.every((p) => p.isbn.length === 13)).toBe(true);
  });

  describe("covers", () => {
    async function oneBook() {
      const { db } = await seeded();
      const row = db.select().from(book).where(eq(book.title, "Dune")).get();
      const cache = join(dirname(db.$client.name), "demo-cache", "covers");
      return { db, bookId: row?.id ?? "", cache };
    }
    const coverOf = (
      db: Awaited<ReturnType<typeof seeded>>["db"],
      id: string,
    ) => db.select().from(book).where(eq(book.id, id)).get()?.coverPath;

    it("uses a cached cover without asking the catalogues", async () => {
      const { db, bookId, cache } = await oneBook();
      const { mkdir, writeFile } = await import("node:fs/promises");
      await mkdir(cache, { recursive: true });
      await writeFile(join(cache, "9780441172719"), await jpeg());
      const spy = vi.fn(async () => null);
      await addDemoCovers(db, [{ bookId, isbn: "9780441172719" }], spy);
      expect(coverOf(db, bookId)).toBeTruthy();
      expect(spy).not.toHaveBeenCalled();
    });

    it("keeps a fetched cover in the cache", async () => {
      const { db, bookId, cache } = await oneBook();
      const image = await jpeg();
      await addDemoCovers(
        db,
        [{ bookId, isbn: "9780441172719" }],
        async () => image,
      );
      expect(existsSync(join(cache, "9780441172719"))).toBe(true);
      expect(coverOf(db, bookId)).toBeTruthy();
    });

    it("drops a cached cover that cannot be read", async () => {
      const { db, bookId, cache } = await oneBook();
      const { mkdir, writeFile } = await import("node:fs/promises");
      await mkdir(cache, { recursive: true });
      const file = join(cache, "9780441172719");
      await writeFile(file, "not an image");
      const spy = vi.fn(async () => null);
      await addDemoCovers(db, [{ bookId, isbn: "9780441172719" }], spy);
      expect(coverOf(db, bookId)).toBeNull();
      expect(existsSync(file)).toBe(false);
      expect(spy).not.toHaveBeenCalled();
    });

    it("leaves the book without a cover when the lookup fails", async () => {
      const { db, bookId } = await oneBook();
      await addDemoCovers(
        db,
        [{ bookId, isbn: "9780441172719" }],
        async () => null,
      );
      expect(coverOf(db, bookId)).toBeNull();
    });
  });
});
