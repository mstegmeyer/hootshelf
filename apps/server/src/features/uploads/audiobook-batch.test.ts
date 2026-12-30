import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestApp } from "../../test/app.ts";
import {
  copyFixture,
  copyWithAlbum,
  copyWithComposer,
  copyWithToneTags,
} from "../../test/audio.ts";
import { image } from "../../test/epub.ts";
import { hashFile } from "../files/common.ts";
import { recordedResponse } from "../metadata/fixtures/recorded.ts";

vi.mock("../files/common.ts", { spy: true });

beforeEach(() => {
  // No catalogue knows anything, unless a test says otherwise.
  vi.stubGlobal("fetch", async () => new Response(null, { status: 404 }));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

type Item = {
  key: string;
  files: number;
  size: number;
  duration: number;
  book: {
    title: string;
    subtitle: string | null;
    authors: string[];
    language: string | null;
    series: { name: string; position: number | null } | null;
  };
  coverUrl: string | null;
  gaps: string[];
  matches: { book: { id: string }; reason: string }[];
  proposal: "new" | "attach" | "skip";
  bookId: string | null;
  problem: { code: string } | null;
};
type Result = {
  key: string;
  bookId: string | null;
  error: { code: string } | null;
};
type Page = { items: Item[]; nextCursor: string | null };

const route = "/api/v1/uploads/import-audiobooks";

async function setup() {
  const app = createTestApp();
  const token = await app.setupAdmin();
  const { importDir } = app.paths;
  const at = (path: string) => join(importDir, path);
  const write = (path: string, bytes: Uint8Array | string) => {
    mkdirSync(dirname(at(path)), { recursive: true });
    writeFileSync(at(path), bytes);
  };
  const page = async (query = "") => {
    const res = await app.request(`${route}${query}`, { token });
    expect(res.status).toBe(200);
    return (await res.json()) as Page;
  };
  const propose = async () => (await page()).items;
  /** Sends the choices for what the folder holds now, or `seen` before. */
  const apply = async (
    ...items: { key: string; [field: string]: unknown }[]
  ) => {
    const listed = await propose();
    return send(
      items.map((choice) => {
        const item = listed.find(({ key }) => key === choice.key);
        return { files: item?.files, size: item?.size, ...choice };
      }),
    );
  };
  const send = async (items: unknown[]) => {
    const res = await app.request(route, {
      method: "POST",
      token,
      body: { items },
    });
    expect(res.status).toBe(200);
    return ((await res.json()) as { results: Result[] }).results;
  };
  const getBook = async (id: string | null | undefined) =>
    (await (await app.request(`/api/v1/books/${id}`, { token })).json()) as {
      title: string;
      subtitle: string | null;
      authors: string[];
      narrators: string[];
      isbns: string[];
      language: string | null;
      description: string | null;
      genre: { key: string | null } | null;
      publishedYear: number | null;
      pageCount: number | null;
      sources: string[];
      duration: number | null;
      coverUrl: string | null;
      series: { name: string; books: { position: number }[] } | null;
      files: { id: string; format: string }[];
    };
  const getTracks = async (fileId: string | undefined) =>
    (await (
      await app.request(`/api/v1/files/${fileId}/tracks`, { token })
    ).json()) as { tracks: { title: string }[] };
  const countBooks = async () => {
    const res = await app.request("/api/v1/books", { token });
    return ((await res.json()) as { total: number }).total;
  };
  const addBook = async (
    title: string,
    authors: string[],
    narrators?: string[],
  ) => {
    const res = await app.request("/api/v1/books", {
      method: "POST",
      token,
      body: { title, authors, narrators, copy: {} },
    });
    expect(res.status).toBe(201);
    return ((await res.json()) as { id: string }).id;
  };
  const signInMember = async () => {
    await app.request("/api/v1/users", {
      method: "POST",
      token,
      body: {
        name: "Ben",
        email: "ben@example.com",
        password: "password123",
        role: "member",
      },
    });
    const member = await app.signIn("ben@example.com", "password123");
    return member.token ?? "";
  };
  return {
    ...app,
    token,
    signInMember,
    at,
    write,
    page,
    propose,
    apply,
    send,
    getBook,
    getTracks,
    countBooks,
    addBook,
  };
}

const tone = {
  SERIES: "Discworld",
  PART: "8",
  SUBTITLE: "A Novel",
  LANGUAGE: "English",
  AUDIBLE_ASIN: "B000000000",
};

describe("the bulk import of audiobooks", () => {
  it("is for admins only", async () => {
    const { request, token, signInMember } = await setup();
    const member = await signInMember();
    for (const [method, path] of [
      ["GET", route],
      ["GET", `${route}/cover?key=x`],
      ["GET", `${route}/lookup?key=x`],
      ["POST", route],
    ] as const) {
      const body =
        method === "POST"
          ? { items: [{ key: "x", action: "new", files: 1, size: 1 }] }
          : undefined;
      expect(
        (await request(path, { method, token: member, body })).status,
      ).toBe(403);
      expect((await request(path, { method, token, body })).status).not.toBe(
        403,
      );
    }
  });

  it("adds a book as Libation's tags describe it", async () => {
    const app = await setup();
    const key = "Guards [B000000000]/";
    copyWithToneTags("cover.m4b", app.at(`${key}Guards.m4b`), tone, {
      "©nam": "Guards! Guards!",
      "©ART": "Ann Author, Bob Writer",
    });
    const [item] = await app.propose();
    expect(item).toMatchObject({
      key,
      files: 1,
      book: {
        title: "Guards! Guards!",
        subtitle: "A Novel",
        authors: ["Ann Author", "Bob Writer"],
        language: "en",
        series: { name: "Discworld", position: 8 },
      },
      proposal: "new",
      problem: null,
    });
    expect(item?.size).toBeGreaterThan(0);
    expect(item?.duration).toBeGreaterThan(0);

    const [result] = await app.apply({ key, action: "new" });
    expect(result).toMatchObject({ key, error: null });
    const book = await app.getBook(result?.bookId);
    expect(book).toMatchObject({
      title: "Guards! Guards!",
      subtitle: "A Novel",
      authors: ["Ann Author", "Bob Writer"],
      language: "en",
      files: [{ format: "audio" }],
    });
    expect(book.series?.name).toBe("Discworld");
    expect(book.series?.books[0]?.position).toBe(8);
    expect(book.duration).toBeGreaterThan(0);
    expect(book.coverUrl).not.toBeNull();
    expect(readdirSync(app.paths.importDir)).toEqual([]);
  });

  describe("what the files leave out", () => {
    const vorleser = { "©nam": "Der Vorleser", "©ART": "Bernhard Schlink" };
    const key = "Vorleser.m4b";

    /** The catalogues answer as recorded; gives the addresses they were asked at. */
    function answerAsRecorded() {
      const asked: string[] = [];
      vi.stubGlobal("fetch", async (input: string | URL) => {
        const url = new URL(input);
        asked.push(url.pathname);
        const { status, body, contentType } = recordedResponse(url);
        return new Response(body, {
          status,
          headers: { "content-type": contentType },
        });
      });
      return asked;
    }

    it("is filled by the catalogues, and nothing else", async () => {
      const app = await setup();
      answerAsRecorded();
      const { SUBTITLE: _, ...plain } = tone;
      copyWithToneTags("cover.m4b", app.at(key), plain, {
        ...vorleser,
        "©des": "As read by its narrator.",
        "©day": "2019",
      });
      const [item] = await app.propose();
      expect(item?.gaps).toEqual(["genre"]);
      const [result] = await app.apply({ key, action: "new" });
      const book = await app.getBook(result?.bookId);
      expect(book).toMatchObject({
        title: "Der Vorleser",
        subtitle: null,
        description: "As read by its narrator.",
        publishedYear: 2019,
        language: "en",
        pageCount: null,
        isbns: [],
      });
      expect(book.genre?.key).toBe("novel");
      expect(book.sources).not.toEqual([]);
    });

    it("asks nobody when nothing is missing", async () => {
      const app = await setup();
      const asked = answerAsRecorded();
      copyWithToneTags("cover.m4b", app.at(key), tone, {
        ...vorleser,
        "©des": "As read by its narrator.",
        "©day": "2019",
        "©gen": "Krimis, Thriller",
      });
      expect((await app.propose())[0]?.gaps).toEqual([]);
      const [result] = await app.apply({ key, action: "new" });
      const book = await app.getBook(result?.bookId);
      expect(book.genre?.key).toBe("crime");
      expect(book.sources).toEqual([]);
      expect(asked).toEqual([]);
    });

    it("is not looked for by a file name alone", async () => {
      const app = await setup();
      const asked = answerAsRecorded();
      copyWithComposer("01 one.mp3", app.at("private.mp3"), "");
      const [item] = await app.propose();
      expect(item?.book.authors).toEqual([]);
      expect(item?.gaps).toContain("authors");
      const [result] = await app.apply({ key: "private.mp3", action: "new" });
      expect(result?.error).toBeNull();
      expect(asked).toEqual([]);
    });

    it("takes the details the client sends only for the gaps", async () => {
      const app = await setup();
      const asked = answerAsRecorded();
      copyWithToneTags("book.m4b", app.at(key), tone, {
        ...vorleser,
        "©des": "As read by its narrator.",
      });
      const [result] = await app.apply({
        key,
        action: "new",
        details: {
          authors: ["Someone Else"],
          description: "A printed edition.",
          publishedYear: 1997,
          sources: ["dnb"],
        },
      });
      expect(await app.getBook(result?.bookId)).toMatchObject({
        authors: ["Bernhard Schlink"],
        description: "As read by its narrator.",
        publishedYear: 1997,
        sources: ["dnb"],
      });
      expect(asked).toEqual([]);
    });

    it("can be looked up before the import", async () => {
      const app = await setup();
      answerAsRecorded();
      copyWithToneTags("book.m4b", app.at(key), tone, vorleser);
      const res = await app.request(`${route}/lookup?key=${key}`, {
        token: app.token,
      });
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({
        foundBy: "title_author",
        match: { title: "Der Vorleser" },
      });
    });

    it("stays out when the catalogues are away", async () => {
      const app = await setup();
      vi.stubGlobal("fetch", async () => new Response(null, { status: 500 }));
      copyWithToneTags("book.m4b", app.at(key), tone, vorleser);
      const res = await app.request(`${route}/lookup?key=${key}`, {
        token: app.token,
      });
      expect(res.status).toBe(502);
      const [result] = await app.apply({ key, action: "new" });
      expect(result?.error).toBeNull();
      expect((await app.getBook(result?.bookId)).description).toBeNull();
    });
  });

  it("stores an Audible number that is an ISBN, unless a book has it", async () => {
    const app = await setup();
    const key = "Gretchen.m4b";
    const place = (fixture: string) =>
      copyWithToneTags(
        fixture,
        app.at(key),
        { AUDIBLE_ASIN: "3844926364" },
        { "©nam": "Gretchen", "©ART": "Susanne Abel" },
      );
    place("book.m4b");
    const [item] = await app.propose();
    expect(item).toMatchObject({
      book: { isbn13: "9783844926361" },
      proposal: "new",
    });
    const [added] = await app.apply({ key, action: "new" });
    const { isbns } = await app.getBook(added?.bookId);
    expect(isbns).toEqual(["9783844926361"]);

    place("cover.m4b");
    const [again] = await app.propose();
    expect(again?.matches).toMatchObject([
      { book: { id: added?.bookId }, reason: "isbn" },
    ]);
    const [other] = await app.apply({ key, action: "new" });
    expect(other?.error).toBeNull();
    expect((await app.getBook(other?.bookId)).isbns).toEqual([]);
  });

  it("gives a book of the library the ISBN too", async () => {
    const app = await setup();
    const bookId = await app.addBook("Gretchen", ["Susanne Abel"]);
    copyWithToneTags(
      "book.m4b",
      app.at("Gretchen.m4b"),
      { AUDIBLE_ASIN: "3844926364" },
      { "©nam": "Gretchen", "©ART": "Susanne Abel" },
    );
    await app.apply({ key: "Gretchen.m4b", action: "attach", bookId });
    expect((await app.getBook(bookId)).isbns).toEqual(["9783844926361"]);
  });

  it("only offers a book whose title has the subtitle in it", async () => {
    const app = await setup();
    const bookId = await app.addBook("Gretchen - Eine unmögliche Liebe", [
      "Susanne Abel",
    ]);
    copyWithToneTags(
      "book.m4b",
      app.at("Gretchen.m4b"),
      { SUBTITLE: "Eine unmögliche Liebe" },
      { "©nam": "Gretchen", "©ART": "Susanne Abel" },
    );
    expect(await app.propose()).toMatchObject([
      { proposal: "new", bookId: null, matches: [{ book: { id: bookId } }] },
    ]);
  });

  it("cuts the texts of the tags to what a book takes", async () => {
    const app = await setup();
    const key = "Long.m4b";
    const authors = Array.from({ length: 30 }, (_, i) => `Author Number ${i}`);
    copyWithToneTags(
      "book.m4b",
      app.at(key),
      { SERIES: "s".repeat(5000), SUBTITLE: "u".repeat(5000) },
      { "©nam": "t".repeat(5000), "©ART": authors.join(", ") },
    );
    const texts = {
      title: "t".repeat(500),
      subtitle: "u".repeat(500),
      authors: authors.slice(0, 20),
      series: { name: "s".repeat(200) },
    };
    const [item] = await app.propose();
    expect(item?.book).toMatchObject(texts);

    const [result] = await app.apply({ key, action: "new" });
    const book = await app.getBook(result?.bookId);
    expect(book).toMatchObject(texts);
    const { tracks } = await app.getTracks(book.files[0]?.id);
    expect(tracks.map((track) => track.title)).toEqual(["t".repeat(500)]);
  });

  it("gives books without narrators those the files name", async () => {
    const app = await setup();
    const named = (title: string) => ({
      "©nam": title,
      "©ART": "Ann Author",
      "©nrt": "Nora Narrator",
    });
    for (const title of ["New", "Without", "With"]) {
      copyWithToneTags(
        "book.m4b",
        app.at(`${title}/${title}.m4b`),
        tone,
        named(title),
      );
    }
    const without = await app.addBook("Without", ["Ann Author"]);
    const typed = await app.addBook("With", ["Ann Author"], ["Hal Hand"]);

    const results = await app.apply(
      { key: "New/", action: "new" },
      { key: "Without/", action: "attach", bookId: without },
      { key: "With/", action: "attach", bookId: typed },
    );
    const narrators = await Promise.all(
      results.map(async ({ bookId }) => (await app.getBook(bookId)).narrators),
    );
    expect(narrators).toEqual([
      ["Nora Narrator"],
      ["Nora Narrator"],
      ["Hal Hand"],
    ]);
  });

  it("reads no whole file for the proposals", async () => {
    const app = await setup();
    copyFixture("book.m4b", app.at("Spike Book.m4b"));
    vi.mocked(hashFile).mockClear();
    expect(await app.propose()).toHaveLength(1);
    expect(hashFile).not.toHaveBeenCalled();
  });

  it("adds to a book of the library, unless it has an audiobook", async () => {
    const app = await setup();
    const bookId = await app.addBook("Spike Book", ["Ada Author"]);
    copyFixture("book.m4b", app.at("Spike.m4b"));
    const [item] = await app.propose();
    expect(item).toMatchObject({ proposal: "attach", bookId });
    expect(
      await app.apply({ key: "Spike.m4b", action: "attach", bookId }),
    ).toEqual([{ key: "Spike.m4b", bookId, error: null }]);

    copyWithToneTags("book.m4b", app.at("Again.m4b"), tone);
    const [again] = await app.propose();
    expect(again).toMatchObject({
      proposal: "skip",
      bookId: null,
      problem: { code: "format_exists" },
    });
    const [refused] = await app.apply({
      key: "Again.m4b",
      action: "attach",
      bookId,
    });
    expect(refused?.error?.code).toBe("format_exists");
    expect(existsSync(app.at("Again.m4b"))).toBe(true);
  });

  it("refuses a file the library has and leaves it there", async () => {
    const app = await setup();
    copyFixture("book.m4b", app.at("One.m4b"));
    await app.apply({ key: "One.m4b", action: "new" });
    copyFixture("book.m4b", app.at("Two.m4b"));
    const [result] = await app.apply({ key: "Two.m4b", action: "new" });
    expect(result).toMatchObject({
      bookId: null,
      error: { code: "duplicate_file" },
    });
    expect(existsSync(app.at("Two.m4b"))).toBe(true);
    expect(await app.countBooks()).toBe(1);
  });

  it("goes on after a file that is still being copied", async () => {
    const app = await setup();
    copyFixture("book.m4b", app.at("Whole.m4b"));
    const bytes = readFileSync(app.at("Whole.m4b"));
    app.write("Cut.m4b", bytes.subarray(0, bytes.length / 2));
    const [cut] = await app.propose();
    expect(cut).toMatchObject({
      key: "Cut.m4b",
      book: { title: "Cut" },
      proposal: "skip",
      problem: { code: "unreadable_file" },
    });
    const results = await app.apply(
      { key: "Cut.m4b", action: "new" },
      { key: "Whole.m4b", action: "new" },
    );
    expect(results.map((r) => r.error?.code ?? null)).toEqual([
      "unreadable_file",
      null,
    ]);
    expect(existsSync(app.at("Cut.m4b"))).toBe(true);
    expect(await app.countBooks()).toBe(1);
  });

  it("imports no folder with files of several books", async () => {
    const app = await setup();
    copyWithAlbum("01 one.mp3", app.at("Mix/a.mp3"), "Emma");
    copyWithAlbum("02 two.mp3", app.at("Mix/b.mp3"), "Dune");
    expect(await app.propose()).toMatchObject([
      {
        key: "Mix/",
        files: 2,
        book: { title: "Mix" },
        proposal: "skip",
        problem: { code: "mixed_folder" },
      },
    ]);
    const [result] = await app.apply({ key: "Mix/", action: "new" });
    expect(result?.error?.code).toBe("mixed_folder");
    expect(await app.countBooks()).toBe(0);
  });

  it("takes a folder with what lies beside the audio, and the empty ones above it", async () => {
    const app = await setup();
    copyWithAlbum("01 one.mp3", app.at("Ann/Emma/01.mp3"), "Emma");
    copyWithAlbum("02 two.mp3", app.at("Ann/Emma/02.mp3"), "Emma");
    app.write("Ann/Emma/Emma.pdf", "%PDF-1.4");
    const [result] = await app.apply({ key: "Ann/Emma/", action: "new" });
    expect(result?.error).toBeNull();
    expect(existsSync(app.at("Ann"))).toBe(false);
    const stored = readdirSync(app.audiobookDir, { recursive: true }).map(
      (path) => String(path).split("/").at(-1),
    );
    expect(stored).toEqual(
      expect.arrayContaining(["Emma", "01.mp3", "02.mp3", "Emma.pdf"]),
    );
  });

  it("takes one of several books in a folder", async () => {
    const app = await setup();
    copyWithAlbum("book.m4b", app.at("Books/a.m4b"), "Emma");
    copyWithAlbum("book.m4b", app.at("Books/b.m4b"), "Dune");
    const [result] = await app.apply({ key: "Books/a.m4b", action: "new" });
    expect(result?.error).toBeNull();
    expect((await app.getBook(result?.bookId)).title).toBe("Emma");
    expect(readdirSync(app.at("Books"))).toEqual(["b.m4b"]);
  });

  it("keeps two books of the same name apart", async () => {
    const app = await setup();
    copyWithAlbum("01 one.mp3", app.at("One/01.mp3"), "Emma");
    copyWithAlbum("02 two.mp3", app.at("Two/02.mp3"), "Emma");
    const results = await app.apply(
      { key: "One/", action: "new" },
      { key: "Two/", action: "new" },
    );
    expect(results.map((r) => r.error)).toEqual([null, null]);
    expect(await app.countBooks()).toBe(2);
    const stored = readdirSync(app.audiobookDir, { recursive: true }).map(
      String,
    );
    expect(stored.filter((path) => path.endsWith(".mp3"))).toHaveLength(2);
    expect(stored.some((path) => path.endsWith("Emma (2).mp3"))).toBe(true);
  });

  it("proposes a new book beside one that may be another volume", async () => {
    const app = await setup();
    const bookId = await app.addBook("Dune", []);
    copyWithAlbum("01 one.mp3", app.at("1.mp3"), "Dune");
    await app.apply({ key: "1.mp3", action: "attach", bookId });
    copyWithAlbum("02 two.mp3", app.at("2.mp3"), "Dune (Band 2)");
    expect(await app.propose()).toMatchObject([
      {
        proposal: "new",
        bookId: null,
        problem: null,
        matches: [{ book: { id: bookId } }],
      },
    ]);
  });

  it("names a set of discs without the disc and finds its book", async () => {
    const app = await setup();
    const bookId = await app.addBook("Dune", []);
    copyWithAlbum("01 one.mp3", app.at("D/CD 1/01.mp3"), "Dune (Disc 1)");
    copyWithAlbum("02 two.mp3", app.at("D/CD 2/01.mp3"), "Dune (Disc 2)");
    expect(await app.propose()).toMatchObject([
      { book: { title: "Dune" }, proposal: "attach", bookId },
    ]);
  });

  it.each([
    ["none", []],
    ["two", ["Emma", "Dune"]],
    ["each", ["Emma", "Dune", "Ulysses"]],
  ])(
    "adds every M4B of a shared folder at once, %s with a VTT",
    async (_, transcribed) => {
      const app = await setup();
      for (const title of ["Emma", "Dune", "Ulysses"]) {
        copyWithAlbum("book.m4b", app.at(`Ada/${title}.m4b`), title);
      }
      for (const title of transcribed) {
        app.write(
          `Ada/${title}.vtt`,
          `WEBVTT\n\n00:00.500 --> 00:00.900\nof ${title}\n`,
        );
      }
      const items = await app.propose();
      expect(items.map(({ key, files }) => [key, files])).toEqual([
        ["Ada/Dune.m4b", 1],
        ["Ada/Emma.m4b", 1],
        ["Ada/Ulysses.m4b", 1],
      ]);

      const results = await app.apply(
        ...items.map(({ key }) => ({ key, action: "new" })),
      );

      const lines = [];
      for (const { bookId, error } of results) {
        expect(error).toBeNull();
        const { files } = (await app.getBook(bookId)) as unknown as {
          files: { id: string }[];
        };
        const res = await app.request(
          `/api/v1/files/${files[0]?.id}/transcript.vtt`,
          { token: app.token },
        );
        lines.push(res.ok ? (await res.text()).match(/of \w+/)?.[0] : null);
      }
      expect(lines).toEqual(
        ["Dune", "Emma", "Ulysses"].map((title) =>
          transcribed.includes(title) ? `of ${title}` : null,
        ),
      );
      expect(existsSync(app.at("Ada"))).toBe(false);
    },
  );

  it("adds two files of one album that are left together one by one", async () => {
    const app = await setup();
    for (const [name, album, title] of [
      ["A1", "Emma", "Part 1"],
      ["A2", "Emma", "Part 2"],
      ["B", "Dune", "Dune"],
    ] as const) {
      const tags = { "©alb": album, "©nam": title };
      copyWithToneTags("book.m4b", app.at(`Ada/${name}.m4b`), {}, tags);
    }

    const results = await app.apply(
      { key: "Ada/B.m4b", action: "new" },
      { key: "Ada/A1.m4b", action: "new" },
      { key: "Ada/A2.m4b", action: "new" },
    );

    expect(results.map(({ error }) => error)).toEqual([null, null, null]);
    expect(await app.countBooks()).toBe(3);
    expect(existsSync(app.at("Ada"))).toBe(false);
  });

  it("finds no file that is not there, and no MP3 track of a folder", async () => {
    const app = await setup();
    copyFixture("01 one.mp3", app.at("Emma/01.mp3"));
    copyFixture("02 two.mp3", app.at("Emma/02.mp3"));
    copyFixture("book.m4b", app.at("Ada/Dune.m4b"));
    const results = await app.send(
      ["Emma/01.mp3", "Ada/Gone.m4b", "Gone/Gone.m4b"].map((key) => ({
        key,
        action: "new",
        files: 1,
        size: 1,
      })),
    );
    expect(results.map(({ error }) => error?.code)).toEqual([
      "not_found",
      "not_found",
      "not_found",
    ]);
    expect(await app.countBooks()).toBe(0);
  });

  it("leaves other books beside a single file where they are", async () => {
    const app = await setup();
    copyWithAlbum("book.m4b", app.at("Herbert/Dune.m4b"), "Dune");
    app.write("Herbert/Messiah/Messiah.epub", "book");
    const [result] = await app.apply({
      key: "Herbert/Dune.m4b",
      action: "new",
    });
    expect(result?.error).toBeNull();
    expect(readdirSync(app.at("Herbert"))).toEqual(["Messiah"]);
  });

  it("refuses a folder that changed since it was listed", async () => {
    const app = await setup();
    copyWithAlbum("01 one.mp3", app.at("Emma/01.mp3"), "Emma");
    const [listed] = await app.propose();
    const choice = {
      key: "Emma/",
      action: "new",
      files: listed?.files,
      size: listed?.size,
    };
    copyWithAlbum("02 two.mp3", app.at("Emma/02.mp3"), "Emma");
    const [changed] = await app.send([choice]);
    expect(changed?.error?.code).toBe("changed");
    expect(existsSync(app.at("Emma/01.mp3"))).toBe(true);
    expect(await app.countBooks()).toBe(0);
  });

  it("refuses a file that grows while it is read", async () => {
    const app = await setup();
    copyWithAlbum("01 one.mp3", app.at("Emma/01.mp3"), "Emma");
    const { hashFile: hash } =
      await vi.importActual<typeof import("../files/common.ts")>(
        "../files/common.ts",
      );
    vi.mocked(hashFile).mockImplementationOnce(async (path) => {
      const read = await hash(path);
      appendFileSync(path, "more");
      return read;
    });
    const [result] = await app.apply({ key: "Emma/", action: "new" });
    expect(result?.error?.code).toBe("changed");
    expect(existsSync(app.at("Emma/01.mp3"))).toBe(true);
    expect(await app.countBooks()).toBe(0);
  });

  it("goes through the folder page by page", async () => {
    const app = await setup();
    for (const name of ["A", "B", "C"]) {
      copyWithAlbum("book.m4b", app.at(`${name}/book.m4b`), name);
    }
    const keys: string[] = [];
    let cursor: string | null = null;
    do {
      const query: string = cursor
        ? `?limit=1&cursor=${encodeURIComponent(cursor)}`
        : "?limit=1";
      const { items, nextCursor } = await app.page(query);
      keys.push(...items.map((item) => item.key));
      cursor = nextCursor;
    } while (cursor);
    expect(keys).toEqual(["A/", "B/", "C/"]);
  });

  it("shows the picture in a file, else the folder's cover image", async () => {
    const app = await setup();
    copyFixture("cover.m4b", app.at("Inside/book.m4b"));
    copyFixture("book.m4b", app.at("Beside/book.m4b"));
    app.write("Beside/cover.jpg", await image("png"));
    copyFixture("book.m4b", app.at("None/book.m4b"));
    const items = await app.propose();
    const answers = await Promise.all(
      items.map(async ({ key, coverUrl }) => {
        const url = `${route}/cover?key=${encodeURIComponent(key)}`;
        const res = await app.request(url, { token: app.token });
        return [key, coverUrl === url, res.status];
      }),
    );
    expect(answers).toEqual([
      ["Beside/", true, 200],
      ["Inside/", true, 200],
      ["None/", false, 404],
    ]);
  });
});
