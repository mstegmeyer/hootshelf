import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  book,
  bookFile,
  bookIdentifier,
  contact,
  copy,
  genre,
  loan,
  location,
  reading,
  readingProgress,
  series,
} from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { testClock } from "../../test/clock.ts";

const UTF8_BOM_BYTES = [0xef, 0xbb, 0xbf];

async function readCsvResponse(res: Response) {
  const bytes = new Uint8Array(await res.arrayBuffer());
  const hasBom =
    bytes.length >= 3 &&
    bytes[0] === UTF8_BOM_BYTES[0] &&
    bytes[1] === UTF8_BOM_BYTES[1] &&
    bytes[2] === UTF8_BOM_BYTES[2];
  const text = Buffer.from(hasBom ? bytes.subarray(3) : bytes).toString("utf8");
  return { hasBom, text };
}

/** Parses RFC 4180 CSV into rows. */
function parseCsv(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r" && input[i + 1] === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      i++;
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

describe("export", () => {
  it("requires sign-in for both exports", async () => {
    const { request } = createTestApp();

    const libraryRes = await request("/api/v1/export/library.csv");
    expect(libraryRes.status).toBe(401);

    const readingRes = await request("/api/v1/export/reading.csv");
    expect(readingRes.status).toBe(401);
  });

  it("exports library copies and files with BOM, headers, locations, loans, and umlauts", async () => {
    const clock = testClock(Date.UTC(2026, 4, 15, 10, 30));
    const { db, request, setupAdmin } = createTestApp(undefined, { clock });
    const token = await setupAdmin();

    const room = db
      .insert(location)
      .values({ name: "Wohnzimmer", position: 0 })
      .returning()
      .get();
    const shelf = db
      .insert(location)
      .values({ name: "Regal Süd", parentId: room.id, position: 0 })
      .returning()
      .get();

    const customGenre = db
      .insert(genre)
      .values({ name: "Erzählungen" })
      .returning()
      .get();

    const brueckenreihe = db
      .insert(series)
      .values({ name: "Brückenreihe", foldedName: "bruckenreihe" })
      .returning()
      .get();

    const bookRow = db
      .insert(book)
      .values({
        title: "Über die Brücke",
        seriesId: brueckenreihe.id,
        seriesPosition: 2.5,
        subtitle: "Ein Rückblick",
        authors: ["Müller, Clara", "Böhm, Lukas"],
        narrators: ["Anna Thalbach", "Jan Weiler"],
        foldedTitle: "uber die brucke",
        publishedYear: 2021,
        pageCount: 312,
        language: "de",
        genreId: customGenre.id,
        createdAt: Date.UTC(2025, 0, 10),
        updatedAt: Date.UTC(2025, 0, 10),
      })
      .returning()
      .get();

    const adminId = (
      (await (await request("/api/v1/session", { token })).json()) as {
        user: { id: string };
      }
    ).user.id;
    db.insert(reading)
      .values({ userId: adminId, bookId: bookRow.id, status: "reading" })
      .run();

    db.insert(bookIdentifier)
      .values([
        { bookId: bookRow.id, isbn13: "9783161484100" },
        { bookId: bookRow.id, isbn13: "9780306406157" },
      ])
      .run();

    const copyRow = db
      .insert(copy)
      .values({
        bookId: bookRow.id,
        locationId: shelf.id,
        format: "hardcover",
        createdAt: Date.UTC(2025, 2, 4),
      })
      .returning()
      .get();

    const borrower = db
      .insert(contact)
      .values({ name: "Jürgen" })
      .returning()
      .get();

    db.insert(loan)
      .values({
        direction: "lent",
        bookId: bookRow.id,
        copyId: copyRow.id,
        contactId: borrower.id,
        startedOn: "2026-04-01",
      })
      .run();

    db.insert(bookFile)
      .values({
        bookId: bookRow.id,
        format: "epub",
        path: "ueber-die-bruecke.epub",
        size: 12345,
        sha256: "abc",
        uploadSha256: "abc",
        createdAt: Date.UTC(2025, 5, 20),
      })
      .run();

    db.insert(bookFile)
      .values({
        bookId: bookRow.id,
        format: "audio",
        path: "ueber-die-bruecke",
        size: 99999,
        sha256: "def",
        uploadSha256: "def",
        createdAt: Date.UTC(2025, 6, 1),
      })
      .run();

    const res = await request("/api/v1/export/library.csv", { token });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("content-disposition")).toBe(
      'attachment; filename="hootshelf-library-2026-05-15.csv"',
    );

    const { hasBom, text } = await readCsvResponse(res);
    expect(hasBom).toBe(true);

    const rows = parseCsv(text);
    expect(rows).toEqual([
      [
        "Title",
        "Subtitle",
        "Authors",
        "Narrators",
        "Series",
        "Series position",
        "ISBNs",
        "Year",
        "Pages",
        "Language",
        "Genre",
        "Reading status",
        "Format",
        "Location",
        "Lent to",
        "Added",
      ],
      [
        "Über die Brücke",
        "Ein Rückblick",
        "Müller, Clara; Böhm, Lukas",
        "Anna Thalbach; Jan Weiler",
        "Brückenreihe",
        "2.5",
        "9780306406157; 9783161484100",
        "2021",
        "312",
        "de",
        "Erzählungen",
        "Reading",
        "Hardcover",
        "Wohnzimmer / Regal Süd",
        "Jürgen",
        "2025-03-04",
      ],
      [
        "Über die Brücke",
        "Ein Rückblick",
        "Müller, Clara; Böhm, Lukas",
        "Anna Thalbach; Jan Weiler",
        "Brückenreihe",
        "2.5",
        "9780306406157; 9783161484100",
        "2021",
        "312",
        "de",
        "Erzählungen",
        "Reading",
        "EPUB",
        "",
        "",
        "2025-06-20",
      ],
      [
        "Über die Brücke",
        "Ein Rückblick",
        "Müller, Clara; Böhm, Lukas",
        "Anna Thalbach; Jan Weiler",
        "Brückenreihe",
        "2.5",
        "9780306406157; 9783161484100",
        "2021",
        "312",
        "de",
        "Erzählungen",
        "Reading",
        "Audiobook",
        "",
        "",
        "2025-07-01",
      ],
    ]);
  });

  it("names a built-in genre in English and leaves status empty for a book the user has not read", async () => {
    const { db, request, setupAdmin } = createTestApp();
    const token = await setupAdmin();
    const novel = db.select().from(genre).where(eq(genre.key, "novel")).get();
    if (!novel) throw new Error("Expected the built-in novel genre");
    const bookRow = db
      .insert(book)
      .values({ title: "Plain", foldedTitle: "plain", genreId: novel.id })
      .returning()
      .get();
    db.insert(copy).values({ bookId: bookRow.id, format: "paperback" }).run();

    const res = await request("/api/v1/export/library.csv", { token });
    const row = parseCsv((await readCsvResponse(res)).text)[1];
    expect(row?.[4]).toBe("");
    expect(row?.[5]).toBe("");
    expect(row?.[10]).toBe("Novel");
    expect(row?.[11]).toBe("");
    expect(row?.[12]).toBe("Paperback");
  });

  it("dates the Added column and the file names in the client's time zone", async () => {
    // 23:30 on 31 December 2025 in the Azores (UTC-1 in winter).
    const clock = testClock(Date.UTC(2026, 0, 1, 0, 30));
    const { db, request, setupAdmin } = createTestApp(undefined, { clock });
    const token = await setupAdmin();
    const add = (title: string, createdAt: number) => {
      const row = db
        .insert(book)
        .values({
          title,
          foldedTitle: title.toLowerCase(),
          createdAt,
          updatedAt: createdAt,
        })
        .returning()
        .get();
      db.insert(copy)
        .values({ bookId: row.id, format: "paperback", createdAt })
        .run();
    };
    // 23:30 on 9 January there.
    add("A winter evening", Date.UTC(2026, 0, 10, 0, 30));
    // 00:30 on 10 July there, in summer time (UTC+0).
    add("B summer night", Date.UTC(2026, 6, 10, 0, 30));

    const added = async (query: string) => {
      const res = await request(`/api/v1/export/library.csv${query}`, {
        token,
      });
      expect(res.status).toBe(200);
      const rows = parseCsv((await readCsvResponse(res)).text);
      return {
        file: res.headers.get("content-disposition"),
        days: rows.slice(1).map((row) => row.at(-1)),
      };
    };

    expect(await added("")).toEqual({
      file: 'attachment; filename="hootshelf-library-2026-01-01.csv"',
      days: ["2026-01-10", "2026-07-10"],
    });
    expect(await added("?timeZone=Atlantic/Azores")).toEqual({
      file: 'attachment; filename="hootshelf-library-2025-12-31.csv"',
      days: ["2026-01-09", "2026-07-10"],
    });

    const readingRes = await request(
      "/api/v1/export/reading.csv?timeZone=Atlantic/Azores",
      { token },
    );
    expect(readingRes.headers.get("content-disposition")).toBe(
      'attachment; filename="hootshelf-reading-2025-12-31.csv"',
    );

    const unknown = await request(
      "/api/v1/export/library.csv?timeZone=Mars/Base",
      { token },
    );
    expect(unknown.status).toBe(400);
    expect((await unknown.json()).error.code).toBe("validation_failed");
  });

  it("quotes commas, double quotes, and line breaks per RFC 4180", async () => {
    const { db, request, setupAdmin } = createTestApp();
    const token = await setupAdmin();

    const trickyTitle = 'Hello, "World"\nLine two';
    const bookRow = db
      .insert(book)
      .values({
        title: trickyTitle,
        subtitle: 'Part "A", Part B',
        authors: ["Doe, Jane"],
        foldedTitle: "hello world line two",
        createdAt: Date.UTC(2026, 0, 1),
        updatedAt: Date.UTC(2026, 0, 1),
      })
      .returning()
      .get();

    db.insert(copy)
      .values({
        bookId: bookRow.id,
        format: "paperback",
        createdAt: Date.UTC(2026, 0, 1),
      })
      .run();

    const res = await request("/api/v1/export/library.csv", { token });
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain('"Hello, ""World""\nLine two"');
    expect(text).toContain('"Part ""A"", Part B"');

    const rows = parseCsv(text);
    expect(rows[1]?.[0]).toBe(trickyTitle);
    expect(rows[1]?.[1]).toBe('Part "A", Part B');
    expect(rows[1]?.[2]).toBe("Doe, Jane");
  });

  it("prefixes text cells that start with a formula character so spreadsheets keep them as text", async () => {
    const { db, request, setupAdmin } = createTestApp();
    const token = await setupAdmin();

    const titles = ["=1+1", "+x", "-x", "@x", "\tx", "\rx", "-x, y"];
    const isbns = [
      "9780306406157",
      "9783161484100",
      "9780131103627",
      "9780140449136",
      "9780262033848",
      "9781491950296",
      "9780451524935",
    ];
    for (const [index, title] of titles.entries()) {
      const bookRow = db
        .insert(book)
        .values({
          title,
          subtitle: `=sub ${index}`,
          authors: [`@author ${index}`],
          language: "+de",
          foldedTitle: `formula ${index}`,
          publishedYear: 1999,
          pageCount: 123,
          createdAt: Date.UTC(2026, 0, 1 + index),
          updatedAt: Date.UTC(2026, 0, 1 + index),
        })
        .returning()
        .get();
      db.insert(bookIdentifier)
        .values({ bookId: bookRow.id, isbn13: isbns[index] ?? "" })
        .run();
      db.insert(copy)
        .values({
          bookId: bookRow.id,
          format: "paperback",
          createdAt: Date.UTC(2026, 0, 1 + index),
        })
        .run();
    }

    const res = await request("/api/v1/export/library.csv", { token });
    expect(res.status).toBe(200);
    const { text } = await readCsvResponse(res);
    const rows = parseCsv(text).slice(1);
    expect(rows).toHaveLength(titles.length);

    for (const row of rows) {
      for (const cell of [row[0], row[1], row[2], row[9]]) {
        expect(/^[=+\-@\t\r]/.test(cell ?? "")).toBe(false);
      }
    }

    // Rows follow the title order, which is the book order: row i is book i.
    expect(rows.map((row) => row[0])).toEqual([
      "'=1+1",
      "'+x",
      "'-x",
      "'@x",
      "'\tx",
      "'\rx",
      "'-x, y",
    ]);
    expect(rows[0]?.[1]).toBe("'=sub 0");
    expect(rows[0]?.[2]).toBe("'@author 0");
    expect(rows[0]?.[9]).toBe("'+de");
    expect(text).toContain('"\'-x, y"');

    rows.forEach((row, index) => {
      expect(row[6]).toBe(isbns[index]);
      expect(row[7]).toBe("1999");
      expect(row[8]).toBe("123");
      expect(row[12]).toBe("Paperback");
      expect(row[15]).toBe(`2026-01-0${index + 1}`);
    });
  });

  it("prefixes reading export title and authors that start with a formula character", async () => {
    const clock = testClock(Date.UTC(2026, 4, 15, 10, 30));
    const { db, request, setupAdmin } = createTestApp(undefined, { clock });
    const token = await setupAdmin();

    const adminSession = (await (
      await request("/api/v1/session", { token })
    ).json()) as { user: { id: string } };

    const bookRow = db
      .insert(book)
      .values({
        title: '=HYPERLINK("http://example.com")',
        authors: ["+Author"],
        foldedTitle: "hyperlink",
        pageCount: 10,
        createdAt: Date.UTC(2026, 0, 1),
        updatedAt: Date.UTC(2026, 0, 1),
      })
      .returning()
      .get();
    db.insert(reading)
      .values({
        userId: adminSession.user.id,
        bookId: bookRow.id,
        status: "reading",
        startedOn: "2026-01-02",
        createdAt: Date.UTC(2026, 0, 2),
        updatedAt: Date.UTC(2026, 0, 2),
      })
      .run();

    const res = await request("/api/v1/export/reading.csv", { token });
    const { text } = await readCsvResponse(res);
    const rows = parseCsv(text);
    expect(rows[1]).toEqual([
      '\'=HYPERLINK("http://example.com")',
      "'+Author",
      "reading",
      "2026-01-02",
      "",
      "10",
      "",
      "",
      "",
    ]);
  });

  it("exports only the signed-in member's reading history with last progress", async () => {
    const clock = testClock(Date.UTC(2026, 4, 15, 10, 30));
    const { db, request, setupAdmin, signIn } = createTestApp(undefined, {
      clock,
    });
    const adminToken = await setupAdmin();

    const memberRes = await request("/api/v1/users", {
      method: "POST",
      token: adminToken,
      body: {
        name: "Ben",
        email: "ben@example.com",
        password: "password123",
      },
    });
    expect(memberRes.status).toBe(201);
    const member = (await memberRes.json()) as { id: string };
    const { token: memberToken } = await signIn(
      "ben@example.com",
      "password123",
    );
    if (!memberToken) throw new Error("Expected member sign-in token");

    const adminSession = (await (
      await request("/api/v1/session", { token: adminToken })
    ).json()) as { user: { id: string } };

    const adminBook = db
      .insert(book)
      .values({
        title: "Admin Secret Book",
        authors: ["Author A"],
        foldedTitle: "admin secret book",
        pageCount: 250,
        createdAt: Date.UTC(2026, 0, 1),
        updatedAt: Date.UTC(2026, 0, 1),
      })
      .returning()
      .get();

    const memberBook = db
      .insert(book)
      .values({
        title: 'Member\'s, "Quoted"\nBook',
        authors: ["Author B", "Author C"],
        foldedTitle: "members quoted book",
        pageCount: 400,
        createdAt: Date.UTC(2026, 0, 2),
        updatedAt: Date.UTC(2026, 0, 2),
      })
      .returning()
      .get();

    const audioBook = db
      .insert(book)
      .values({
        title: "Hörbuch",
        authors: ["Sprecher"],
        foldedTitle: "horbuch",
        duration: 7_200_000,
        createdAt: Date.UTC(2026, 0, 3),
        updatedAt: Date.UTC(2026, 0, 3),
      })
      .returning()
      .get();

    db.insert(reading)
      .values({
        userId: adminSession.user.id,
        bookId: adminBook.id,
        status: "read",
        startedOn: "2026-01-01",
        endedOn: "2026-01-10",
        createdAt: Date.UTC(2026, 0, 1),
        updatedAt: Date.UTC(2026, 0, 10),
      })
      .run();

    const memberReading = db
      .insert(reading)
      .values({
        userId: member.id,
        bookId: memberBook.id,
        status: "reading",
        startedOn: "2026-02-01",
        createdAt: Date.UTC(2026, 1, 1),
        updatedAt: Date.UTC(2026, 1, 1),
      })
      .returning()
      .get();

    db.insert(readingProgress)
      .values([
        { readingId: memberReading.id, date: "2026-02-02", page: 50 },
        { readingId: memberReading.id, date: "2026-02-05", page: 142 },
      ])
      .run();

    const audioReading = db
      .insert(reading)
      .values({
        userId: member.id,
        bookId: audioBook.id,
        status: "reading",
        startedOn: "2026-03-01",
        createdAt: Date.UTC(2026, 2, 1),
        updatedAt: Date.UTC(2026, 2, 1),
      })
      .returning()
      .get();

    db.insert(readingProgress)
      .values({
        readingId: audioReading.id,
        date: "2026-03-02",
        time: 5_025_000, // 1:23:45
      })
      .run();

    const res = await request("/api/v1/export/reading.csv", {
      token: memberToken,
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("content-disposition")).toBe(
      'attachment; filename="hootshelf-reading-2026-05-15.csv"',
    );

    const { hasBom, text } = await readCsvResponse(res);
    expect(hasBom).toBe(true);
    expect(text).not.toContain("Admin Secret Book");

    const rows = parseCsv(text);
    expect(rows).toEqual([
      [
        "Title",
        "Authors",
        "Status",
        "Started",
        "Finished",
        "Pages",
        "Last page",
        "Last time",
        "Format",
      ],
      [
        "Hörbuch",
        "Sprecher",
        "reading",
        "2026-03-01",
        "",
        "",
        "",
        "1:23:45",
        "",
      ],
      [
        'Member\'s, "Quoted"\nBook',
        "Author B; Author C",
        "reading",
        "2026-02-01",
        "",
        "400",
        "142",
        "",
        "",
      ],
    ]);
  });

  it("names how each book was read in the reading export", async () => {
    const { db, request, setupAdmin } = createTestApp();
    const token = await setupAdmin();
    const { user } = (await (
      await request("/api/v1/session", { token })
    ).json()) as { user: { id: string } };
    const row = db
      .insert(book)
      .values({ title: "Emma", authors: [], foldedTitle: "emma" })
      .returning()
      .get();
    db.insert(reading)
      .values(
        (["print", "ebook", "audiobook", null] as const).map((format, i) => ({
          userId: user.id,
          bookId: row.id,
          status: "read" as const,
          format,
          createdAt: Date.UTC(2026, 0, i + 1),
        })),
      )
      .run();

    const res = await request("/api/v1/export/reading.csv", { token });
    const rows = parseCsv((await readCsvResponse(res)).text);
    expect(rows.map((cells) => cells.at(-1))).toEqual([
      "Format",
      "",
      "Audiobook",
      "E-book",
      "Print",
    ]);
  });
});
