// Shared by the data module's tests: a real server with a household library
// built through its API, and local copies pulled from it. Tests only; it
// runs on Node.

import { cpSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { fold } from "@hootshelf/core";
import { type DrizzleConfig, type SQL, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import { createApi } from "../api.ts";
import {
  applyPull,
  type PullResponse,
  pullRequest,
  sharedFormat,
  syncFormat,
} from "../pull.ts";
import { type LocalDb, prepareLocalDb, syncedTables } from "../schema.ts";

export type Api = ReturnType<typeof createApi>;

/**
 * What the fixture uses of `createTestApp()` from `@hootshelf/server/test`.
 * Tests pass it in because only they may import that module: the app's own
 * typecheck, which also reads this file, cannot compile it.
 */
export type TestApp = {
  app: {
    request(
      input: RequestInfo | URL,
      init?: RequestInit,
    ): Promise<Response> | Response;
  };
  db: {
    $client: {
      prepare(sql: string): { run(...params: unknown[]): unknown };
    };
  };
  audiobookDir: string;
  setupAdmin(): Promise<string>;
  signIn(email: string, password: string): Promise<{ token: string | null }>;
};

/** What the households below need, which a server reached over HTTP has too. */
export type TestServer = Pick<TestApp, "app" | "setupAdmin" | "signIn">;

type Success<Res extends { json(): Promise<unknown> }> = Exclude<
  Awaited<ReturnType<Res["json"]>>,
  { error: unknown }
>;

/** The body of a successful response; throws with the error otherwise. */
export async function ok<
  Res extends { ok: boolean; status: number; json(): Promise<unknown> },
>(request: Promise<Res>): Promise<Success<Res>> {
  const res = await request;
  const body = await res.json();
  if (!res.ok) throw new Error(`${res.status}: ${JSON.stringify(body)}`);
  return body as Success<Res>;
}

/** Every item of a paged list, fetched page by page. */
export async function allPages<Item>(
  fetchPage: (
    cursor: string | undefined,
  ) => Promise<{ items: Item[]; nextCursor: string | null; total: number }>,
) {
  const items: Item[] = [];
  let cursor: string | undefined;
  let total = 0;
  do {
    const page = await fetchPage(cursor);
    items.push(...page.items);
    total = page.total;
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  return { items, total };
}

/** The test app's admin signed in, and a way to add members. */
export async function signInAdmin(server: TestServer) {
  const connect = (token: string) =>
    createApi(
      "http://server.test",
      token,
      async (input, init) => await server.app.request(input, init),
    );
  const adminToken = await server.setupAdmin();
  const api = connect(adminToken);
  const users = await ok(api.users.$get({ query: {} }));
  const id = users.items[0]?.id ?? "";

  /** Adds a member and returns them signed in. */
  const addMember = async (name: string, email: string) => {
    const password = "password123";
    const created = await ok(
      api.users.$post({ json: { name, email, password } }),
    );
    const { token } = await server.signIn(email, password);
    if (!token) throw new Error(`${email} could not sign in`);
    return { id: created.id, api: connect(token), token };
  };

  return { admin: { id, api, token: adminToken }, addMember };
}

/**
 * What the test transport does with a request instead of delivering it:
 * fail as a network does before the server sees it (`fail`) or after the
 * server handled it (`drop`), answer with a status without reaching it, or
 * never answer at all (`hang`) until the request is aborted, or answer with
 * a response of the test's own.
 */
export type Fault = "fail" | "drop" | "hang" | number | Response;

/**
 * A `fetch` to the test app that fails where `fault` says and lists the
 * requests that reached the server, as "METHOD /path".
 */
export function transport(server: TestServer) {
  const control = {
    reached: [] as string[],
    /** How many requests the server is at work on. */
    answering: 0,
    fault: (
      _request: Request,
    ): Fault | undefined | Promise<Fault | undefined> => undefined,
    fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      // React Native's Request, which the app's typecheck sees, takes no URL.
      const request = new Request(
        input instanceof URL ? input.href : input,
        init,
      );
      const fault = await control.fault(request.clone());
      if (fault === "hang") {
        await new Promise<never>((_, reject) => {
          const abort = () => reject(new DOMException("Aborted", "AbortError"));
          if (request.signal.aborted) abort();
          request.signal.addEventListener("abort", abort);
        });
      }
      if (fault === "fail") throw new TypeError("Network request failed");
      if (fault instanceof Response) return fault;
      if (typeof fault === "number") {
        return Response.json(
          { error: { code: "test", message: "Answered by the test" } },
          { status: fault },
        );
      }
      control.answering++;
      const res = await server.app.request(request);
      // Read here, so that it is there in full once nothing is being answered.
      const body = await res.arrayBuffer();
      control.answering--;
      control.reached.push(
        `${request.method} ${new URL(request.url).pathname}`,
      );
      if (fault === "drop") throw new TypeError("Network request failed");
      return new Response(body.byteLength > 0 ? body : null, res);
    },
  };
  return control;
}

/**
 * Where the queue's tests start: the admin reading Dune (600 pages, at page
 * 100), Momo without a page count, The Hobbit lent to Lena, Letters with
 * nothing but its copy, and a member, Ben; pulled into a local copy that
 * syncs through a transport the test controls.
 */
export async function queueHousehold(server: TestServer) {
  const { admin, addMember } = await signInAdmin(server);
  const member = await addMember("Ben", "ben@example.com");
  const { api } = admin;
  const add = (title: string, pageCount?: number) =>
    ok(api.books.$post({ json: { title, authors: [], pageCount, copy: {} } }));
  const dune = await add("Dune", 600);
  const momo = await add("Momo");
  const hobbit = await add("The Hobbit", 310);
  const letters = await add("Letters");
  const copyOf = (b: { copies: { id: string }[] }) => b.copies[0]?.id ?? "";

  await ok(
    api.reading.books[":bookId"].$put({
      param: { bookId: dune.id },
      json: { status: "reading", date: "2026-11-01" },
    }),
  );
  await ok(
    api.reading.books[":bookId"].progress.$post({
      param: { bookId: dune.id },
      json: { date: "2026-11-02", page: 100 },
    }),
  );
  const lena = await ok(api.contacts.$post({ json: { name: "Lena" } }));
  const lent = await ok(
    api.loans.lent.$post({
      json: {
        copyId: copyOf(hobbit),
        contact: { id: lena.id },
        startedOn: "2026-11-01",
      },
    }),
  );

  const db = localCopy();
  await pullInto(db, api);
  const net = transport(server);
  return {
    admin,
    member,
    db,
    net,
    actor: { userId: admin.id, newId: () => crypto.randomUUID() },
    server: {
      baseUrl: "http://server.test",
      token: admin.token,
      userId: admin.id,
      fetch: net.fetch,
    },
    books: {
      dune: dune.id,
      momo: momo.id,
      hobbit: hobbit.id,
      letters: letters.id,
    },
    copies: {
      dune: copyOf(dune),
      momo: copyOf(momo),
      hobbit: copyOf(hobbit),
      letters: copyOf(letters),
    },
    lena: lena.id,
    hobbitLoan: lent.id,
    /** The tables a fresh install would pull from the server now. */
    serverTables: async () => {
      const fresh = localCopy();
      await pullInto(fresh, api);
      return tablesOf(fresh);
    },
  };
}

/** Every synced table's rows by id, for comparing whole copies. */
export function tablesOf(db: LocalDb) {
  return Object.fromEntries(
    Object.values(syncedTables).map((table) => {
      const { name } = getTableConfig(table);
      return [name, db.all(sql.raw(`select * from "${name}" order by "id"`))];
    }),
  );
}

/** An empty in-memory copy, as a freshly installed app has. */
export function localCopy(config: DrizzleConfig = {}) {
  const db: LocalDb = drizzle(":memory:", config);
  prepareLocalDb(db);
  return db;
}

/** Pulls from the server into `db` as the app does; returns the replaced tables. */
export async function pullInto(db: LocalDb, api: Api) {
  const { syncFormats } = await ok(api.instance.$get());
  return applyPull(
    db,
    await ok(
      api.sync.pull.$post({
        json: pullRequest(db, sharedFormat(syncFormats)),
      }),
    ),
  );
}

let uploads = 0;
const pdf = () =>
  new File(
    [`%PDF-1.4\n% Upload ${++uploads}\ntrailer<<>>\n%%EOF\n`],
    "book.pdf",
  );

/** Sends a PDF as an upload, in one piece, and returns the upload's id. */
async function uploadPdf(api: Api) {
  const { id } = await ok(api.uploads.$post({ json: {} }));
  const bytes = new Uint8Array(await pdf().arrayBuffer());
  await ok(
    api.uploads[":id"].files.$put(
      {
        param: { id },
        query: {
          name: "book.pdf",
          offset: "0",
          total: String(bytes.length),
        },
      },
      { init: { body: bytes } },
    ),
  );
  return id;
}

/** Uploads a PDF as the book's file, in place of one it has, and returns the file's id. */
export async function addPdf(api: Api, bookId: string) {
  const book = await ok(
    api.books[":id"].files.$post({
      param: { id: bookId },
      json: { upload: await uploadPdf(api), replace: true },
    }),
  );
  return book.files.find((file) => file.format === "pdf")?.id ?? "";
}

const covers = {
  green:
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  // Has no tone.
  grey: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWNoaGgAAAMEAYEezv+mAAAAAElFTkSuQmCC",
};

/** Gives the book a cover of one colour. */
export const addCover = (
  api: Api,
  bookId: string,
  colour: keyof typeof covers,
) =>
  ok(
    api.books[":id"].cover.$put({
      param: { id: bookId },
      form: {
        file: new File([Buffer.from(covers[colour], "base64")], "cover.png"),
      },
    }),
  );

/**
 * A household library with two users, nested places, built-in and custom
 * genres, series, loans in both directions, readings in every status, and titles,
 * authors and people's names that exercise the search and sort rules, with
 * accents, umlauts and every case.
 */
export async function buildLibrary(server: TestApp) {
  const { admin, addMember } = await signInAdmin(server);
  const member = await addMember("Ben", "ben@example.com");
  const { api } = admin;

  const place = async (name: string, parentId?: string) =>
    (await ok(api.locations.$post({ json: { name, parentId } }))).id;
  const home = await place("Living room");
  const shelf = await place("Shelf A", home);
  const topBoard = await place("Top board", shelf);
  const study = await place("Study");
  const attic = await place("Attic");

  const genres = (await ok(api.genres.$get())).items;
  const genreKeyed = (key: string) =>
    genres.find((g) => g.key === key)?.id ?? "";
  const scienceFiction = genreKeyed("science-fiction");
  const fantasy = genreKeyed("fantasy");
  await ok(
    api.genres[":id"].$patch({
      param: { id: fantasy },
      json: { name: "Fantasy & fairy tales" },
    }),
  );
  const boardGames = (
    await ok(api.genres.$post({ json: { name: "Board games" } }))
  ).id;

  type NewBook = Parameters<Api["books"]["$post"]>[0]["json"];
  const add = async (json: NewBook, by: Api = api) =>
    await ok(by.books.$post({ json }));
  const copyOf = (b: { copies: { id: string }[] }) => b.copies[0]?.id ?? "";

  const dune = await add({
    title: "Dune",
    authors: ["Frank Herbert", "Brian Herbert"],
    narrators: ["Anna Thalbach", "Jan Weiler"],
    isbns: ["9780441013593"],
    pageCount: 600,
    genreId: scienceFiction,
    copy: { locationId: topBoard, format: "paperback", note: "Signed" },
  });
  await ok(
    api.books[":id"].copies.$post({
      param: { id: dune.id },
      json: { locationId: study, format: "hardcover" },
    }),
  );
  const messiah = await add({
    title: "dune messiah",
    authors: ["Frank Herbert"],
    genreId: scienceFiction,
    copy: { locationId: shelf },
  });
  const hobbit = await add({
    title: "The Hobbit",
    authors: ["J. R. R. Tolkien"],
    isbns: ["978-0-547-92822-7"],
    pageCount: 310,
    genreId: fantasy,
    copy: {},
  });
  const earthsea = await add({
    title: "A Wizard of Earthsea",
    authors: ["Ursula K. Le Guin"],
    genreId: fantasy,
    copy: { locationId: home },
  });
  const letters = await add({
    title: "Letters",
    authors: ["Vincent van Gogh"],
    genreId: boardGames,
    copy: { locationId: study, format: "other" },
  });
  const poems = await add({ title: "anonymous poems", authors: [], copy: {} });
  const apples = await add({
    title: "Äpfel und Birnen",
    authors: ["Émile Zola"],
    narrators: ["Jürgen Vögé"],
    copy: { locationId: topBoard },
  });
  const apfel = await add({
    title: "Apfel",
    authors: ["Hans Müller"],
    copy: {},
  });
  const zebra = await add({
    title: "Zebra",
    authors: ["Johann Strauß"],
    copy: {},
  });
  // Letters Unicode does not decompose, and an accented surname.
  const encyclopaedia = await add({
    title: "Encyclopædia of Œuvres",
    authors: ["Søren Ålund", "Stanisław Đurić"],
    copy: {},
  });
  const frankenstein = await add({
    title: "Frankenstein",
    authors: ["MARY SHELLEY"],
    pageCount: 280,
    copy: { locationId: study },
  });
  const quiz = await add({
    title: "100% Fun_Facts",
    authors: ["Quiz Master"],
    copy: { locationId: shelf },
  });
  const emma = await add(
    { title: "Emma", authors: ["Jane Austen"], pageCount: 400, copy: {} },
    member.api,
  );
  const emmaShouting = await add({
    title: "EMMA",
    authors: ["Jane Austen"],
    copy: {},
  });

  const momo = await add({
    title: "Momo",
    authors: ["Michael Ende"],
    narrators: ["Anna Thalbach"],
    isbns: ["9783522202107"],
    copy: { locationId: shelf, format: "hardcover" },
  });
  await addPdf(api, momo.id);
  const ebook = await add({
    title: "Ebook Only",
    authors: ["Cory Doctorow"],
    pageCount: 200,
    upload: await uploadPdf(api),
  });
  const borrowed = await add({
    title: "Borrowed Book",
    authors: ["Someone Else"],
    borrowedFrom: { name: "Marta" },
    borrowedOn: "2026-10-01",
  });
  const wanted = await add(
    { title: "Wish List Book", authors: ["Wanda Want"], wantToRead: true },
    member.api,
  );
  // One in every list that shows covers, and one without a tone.
  for (const { id } of [momo, dune, hobbit, wanted]) {
    await addCover(api, id, "green");
  }
  await addCover(api, messiah.id, "grey");

  const newSeries = async (name: string) =>
    (await ok(api.series.$post({ json: { name } }))).id;
  const duneSeries = await newSeries("Dune");
  const paradiseSeries = await newSeries("Ärger im Paradies");
  const emptySeries = await newSeries("Empty");
  // Close to its book's title: a search for it finds the book, so the book
  // must not be suggested as a near match.
  const zebrasSeries = await newSeries("Zebras");
  const inSeries = (
    id: string,
    seriesId: string,
    seriesPosition: number | null,
  ) =>
    ok(
      api.books[":id"].$patch({
        param: { id },
        json: { seriesId, seriesPosition },
      }),
    );
  // Positions with a decimal, a zero, none and a tie, and books outside the
  // Library, which a series lists but the Library does not.
  await inSeries(wanted.id, duneSeries, 0);
  await inSeries(dune.id, duneSeries, 1);
  await inSeries(borrowed.id, duneSeries, 1.5);
  await inSeries(messiah.id, duneSeries, 2);
  await inSeries(quiz.id, duneSeries, null);
  await inSeries(apples.id, paradiseSeries, 2);
  await inSeries(apfel.id, paradiseSeries, 2);
  await inSeries(zebra.id, zebrasSeries, 1);

  const lent = await ok(
    api.loans.lent.$post({
      json: {
        copyId: copyOf(dune),
        contact: { name: "Lena" },
        startedOn: "2026-11-05",
      },
    }),
  );
  await ok(
    api.loans.lent.$post({
      json: {
        copyId: copyOf(messiah),
        contact: { id: lent.contact.id },
        startedOn: "2026-11-06",
      },
    }),
  );
  const returned = await ok(
    api.loans.lent.$post({
      json: {
        copyId: copyOf(hobbit),
        contact: { name: "Tom" },
        startedOn: "2026-10-01",
      },
    }),
  );
  await ok(
    api.loans[":id"].return.$post({
      param: { id: returned.id },
      json: { endedOn: "2026-10-15" },
    }),
  );
  for (const name of ["Élodie", "Ömer", "Øystein", "zoë"]) {
    await ok(api.contacts.$post({ json: { name } }));
  }

  const setStatus = (
    by: Api,
    bookId: string,
    status: "want" | "reading" | "abandoned",
    date = "2026-11-01",
  ) =>
    ok(
      by.reading.books[":bookId"].$put({
        param: { bookId },
        json: { status, date },
      }),
    );
  const progress = (by: Api, bookId: string, date: string, page: number) =>
    ok(
      by.reading.books[":bookId"].progress.$post({
        param: { bookId },
        json: { date, page },
      }),
    );
  const finish = (by: Api, bookId: string, date: string | null) =>
    ok(
      by.reading.books[":bookId"].finish.$post({
        param: { bookId },
        json: { date },
      }),
    );

  await setStatus(api, dune.id, "reading");
  await progress(api, dune.id, "2026-11-02", 150);
  await progress(api, dune.id, "2026-11-03", 170);
  await progress(api, dune.id, "2026-11-03", 165);
  await setStatus(api, messiah.id, "reading", "2026-07-01");
  await finish(api, hobbit.id, "2026-10-10");
  await setStatus(api, hobbit.id, "reading", "2026-11-10");
  await progress(api, hobbit.id, "2026-11-11", 300);
  // Simulate legacy data whose pageCount ended up below already-logged progress.
  server.db.$client
    .prepare("update book set page_count = ? where id = ?")
    .run(250, hobbit.id);
  await setStatus(api, earthsea.id, "want");
  await setStatus(api, letters.id, "abandoned");
  await finish(api, poems.id, null);
  await setStatus(api, momo.id, "reading");
  await progress(api, momo.id, "2026-11-04", 80);
  await setStatus(api, ebook.id, "reading");
  await progress(api, ebook.id, "2026-11-04", 0);
  await setStatus(member.api, dune.id, "want");
  await finish(member.api, hobbit.id, "2026-09-01");
  await setStatus(member.api, emma.id, "reading");
  await progress(member.api, emma.id, "2026-11-05", 50);

  return {
    admin,
    member,
    locations: { home, shelf, topBoard, study, attic },
    genres: { scienceFiction, fantasy, boardGames },
    series: {
      dune: duneSeries,
      paradise: paradiseSeries,
      empty: emptySeries,
      zebras: zebrasSeries,
    },
    books: {
      dune: dune.id,
      messiah: messiah.id,
      hobbit: hobbit.id,
      earthsea: earthsea.id,
      letters: letters.id,
      poems: poems.id,
      apples: apples.id,
      apfel: apfel.id,
      zebra: zebra.id,
      encyclopaedia: encyclopaedia.id,
      frankenstein: frankenstein.id,
      quiz: quiz.id,
      emma: emma.id,
      emmaShouting: emmaShouting.id,
      momo: momo.id,
      ebook: ebook.id,
      borrowed: borrowed.id,
      wanted: wanted.id,
    },
  };
}

export type Library = Awaited<ReturnType<typeof buildLibrary>>;

type Row = Record<string, string | number | boolean | null | string[]>;

/**
 * The folded columns the server stores with a book, made with the phone's
 * `fold`: the parity tests compare them with the server's.
 */
export const foldedColumns = (
  title: string,
  authors: string[],
  sortAs: string,
  narrators: string[] = [],
) => ({
  foldedTitle: fold(title),
  foldedSortKey: fold(sortAs),
  foldedSearchText: [title, ...authors, ...narrators].map(fold).join("\n"),
});

const tableOf = (records: Row[]) => ({
  hash: `rows:${records.length}`,
  columns: Object.keys(records[0] ?? {}),
  rows: records.map((record) => Object.values(record)),
});

/**
 * A pull bringing a household of `size` books, for measuring queries at the
 * size of a real library: nested places, series, one or two copies per book,
 * some e-books and loans, and readings with progress for both members, every
 * fifth book's in time.
 */
export function largeLibrary(size: number): PullResponse {
  const users = ["user-1", "user-2"];
  const genres = Array.from({ length: 12 }, (_, i) => ({
    id: `genre-${i}`,
    key: i < 8 ? `key-${i}` : null,
    name: i < 8 ? null : `Genre ${i}`,
  }));
  const locations = Array.from({ length: 30 }, (_, i) => ({
    id: `location-${i}`,
    parentId: i < 5 ? null : `location-${Math.floor(i / 5) - 1}`,
    name: `Place ${i}`,
    position: i % 5,
  }));
  const contacts = Array.from({ length: 20 }, (_, i) => ({
    id: `contact-${i}`,
    name: `Friend ${i}`,
  }));
  const series = Array.from({ length: 10 }, (_, i) => ({
    id: `series-${i}`,
    name: `Series ${i}`,
    foldedName: `series ${i}`,
    createdAt: 1_700_000_000_000,
  }));
  const books: Row[] = [];
  const identifiers: Row[] = [];
  const copies: Row[] = [];
  const files: Row[] = [];
  const loans: Row[] = [];
  const readings: Row[] = [];
  const progress: Row[] = [];
  const statuses = ["want", "reading", "read", "abandoned"] as const;
  for (let i = 0; i < size; i++) {
    const id = `book-${i}`;
    const title = `${["The", "A", "my", "Über"][i % 4]} Story ${i}`;
    const authors = [`Author${i % 97} Surname${i % 89}`];
    const sortAs = `Surname${i % 89}, Author${i % 97}`;
    const narrators = i % 10 === 0 ? [`Narrator${i % 13}`] : [];
    books.push({
      id,
      title,
      subtitle: null,
      authors,
      narrators,
      sortAs,
      ...foldedColumns(title, authors, sortAs, narrators),
      description: "A book",
      pageCount: i % 10 === 0 ? null : 100 + (i % 500),
      duration: i % 5 === 0 ? 36_000_000 : null,
      publishedYear: 1950 + (i % 70),
      language: "en",
      coverPath: i % 2 ? `${id}.jpg` : null,
      sources: [],
      genreId: i % 5 === 0 ? null : `genre-${i % 12}`,
      seriesId: `series-${i % 10}`,
      seriesPosition: i % 7 === 0 ? null : Math.floor(i / 10),
      createdAt: 1_700_000_000_000 + i * 1000,
      createdBy: users[i % 2] ?? null,
    });
    identifiers.push({
      id: `isbn-${i}`,
      bookId: id,
      isbn13: `978${String(i).padStart(10, "0")}`,
    });
    for (let c = 0; c < 1 + (i % 3 === 0 ? 1 : 0); c++) {
      const copyId = `copy-${i}-${c}`;
      copies.push({
        id: copyId,
        bookId: id,
        locationId: i % 7 === 0 ? null : `location-${i % 30}`,
        format: "paperback",
        note: null,
        createdAt: 1_700_000_000_000 + i * 1000 + c,
        createdBy: null,
      });
      if (i % 20 === c) {
        loans.push({
          id: `loan-${i}-${c}`,
          direction: "lent",
          bookId: id,
          copyId,
          contactId: `contact-${i % 20}`,
          startedOn: "2026-10-01",
          endedOn: i % 40 === 0 ? "2026-10-20" : null,
          dueOn: i % 3 === 0 ? "2026-11-01" : null,
          note: null,
        });
      }
    }
    if (i % 10 === 3) {
      files.push({
        id: `file-${i}`,
        bookId: id,
        format: "epub",
        path: `Books/${id}.epub`,
        size: 1000,
        sha256: `sha-${i}`,
        isProtected: false,
        createdAt: 1_700_000_000_000,
        createdBy: null,
      });
    }
    for (const [u, userId] of users.entries()) {
      if ((i + u) % 3 !== 0) continue;
      const readingId = `reading-${i}-${u}`;
      const status = statuses[(i + u) % 4] ?? "want";
      readings.push({
        id: readingId,
        userId,
        bookId: id,
        status,
        startedOn: "2026-01-01",
        endedOn: null,
        createdAt: 1_700_000_000_000 + i,
      });
      for (let p = 0; p < 3; p++) {
        progress.push({
          id: `progress-${i}-${u}-${p}`,
          readingId,
          date: `2026-02-0${p + 1}`,
          page: i % 5 === 0 ? null : 10 * (p + 1),
          time: i % 5 === 0 ? 3_600_000 * (p + 1) : null,
        });
      }
    }
  }
  return {
    format: syncFormat,
    tables: {
      member: tableOf(users.map((id, i) => ({ id, name: `Member ${i}` }))),
      genre: tableOf(genres),
      series: tableOf(series),
      book: tableOf(books),
      bookIdentifier: tableOf(identifiers),
      location: tableOf(locations),
      copy: tableOf(copies),
      bookFile: tableOf(files),
      contact: tableOf(contacts),
      loan: tableOf(loans),
      reading: tableOf(readings),
      readingProgress: tableOf(progress),
      readingGoal: {
        hash: "readingGoal",
        columns: ["id", "userId", "year", "books", "pages"],
        rows: [],
      },
    },
  };
}

/**
 * Books with time entries beside the page entries of the other fixtures: a
 * book with both totals and a read-through mixing both units (one day has a
 * page and a time), a book with only a length, a dated finish that got its
 * length later, and a time entry on a book that has no length (put in
 * directly, as the API refuses it).
 */
export async function addListeningCases(
  server: TestApp & { db: { run(query: SQL): unknown } },
  { admin, member }: Pick<Library, "admin" | "member">,
) {
  const { api } = admin;
  const add = (title: string, pageCount?: number, duration?: number) =>
    ok(
      api.books.$post({
        json: { title, authors: [], pageCount, duration, copy: {} },
      }),
    );
  const setStatus = (by: Api, bookId: string, date: string) =>
    ok(
      by.reading.books[":bookId"].$put({
        param: { bookId },
        json: { status: "reading", date },
      }),
    );
  const log = (
    by: Api,
    bookId: string,
    date: string,
    reached: { page: number } | { time: number },
  ) =>
    ok(
      by.reading.books[":bookId"].progress.$post({
        param: { bookId },
        json: { date, ...reached },
      }),
    );

  const both = await add("Both Totals", 400, 36_000_000);
  await setStatus(api, both.id, "2026-03-01");
  await log(api, both.id, "2026-03-01", { page: 120 });
  await log(api, both.id, "2026-03-02", { time: 21_600_000 });
  await log(api, both.id, "2026-04-03", { page: 300 });
  await log(api, both.id, "2026-04-03", { time: 25_000_000 });

  const audio = await add("Audio Only", undefined, 36_000_000);
  await setStatus(api, audio.id, "2026-02-01");
  await log(api, audio.id, "2026-02-01", { time: 3_600_000 });
  await log(api, audio.id, "2026-02-03", { time: 14_400_000 });
  await ok(
    api.reading.books[":bookId"].finish.$post({
      param: { bookId: audio.id },
      json: { date: "2026-02-10" },
    }),
  );
  await setStatus(member.api, audio.id, "2026-02-01");
  await log(member.api, audio.id, "2026-02-02", { time: 7_200_000 });

  const late = await add("Late Audio");
  await ok(
    api.reading.books[":bookId"].finish.$post({
      param: { bookId: late.id },
      json: { date: "2026-05-10" },
    }),
  );
  await ok(
    api.books[":id"].$patch({
      param: { id: late.id },
      json: { duration: 18_000_000 },
    }),
  );

  const orphan = await add("Orphan Time", 400);
  await setStatus(api, orphan.id, "2026-06-01");
  await log(api, orphan.id, "2026-06-01", { page: 100 });
  const { current } = await ok(
    api.reading.books[":bookId"].$get({ param: { bookId: orphan.id } }),
  );
  server.db.run(
    sql`insert into reading_progress (id, reading_id, date, time) values ('orphan-time', ${current?.id}, '2026-06-02', 5000)`,
  );
  await log(api, orphan.id, "2026-06-03", { page: 150 });

  return {
    both: both.id,
    audio: audio.id,
    late: late.id,
    orphan: orphan.id,
  };
}

const audioFixtures = decodeURIComponent(
  new URL(
    "../../../../server/src/features/audiobooks/fixtures/",
    import.meta.url,
  ).pathname,
);

/**
 * Puts a folder of mp3 fixtures in the server's import folder and returns
 * the id of an upload of it.
 */
export async function stageAudiobook(
  server: TestApp,
  api: Api,
  name: string,
  files: string[],
) {
  const folder = join(server.audiobookDir, "_import", name);
  mkdirSync(folder, { recursive: true });
  for (const file of files) {
    cpSync(join(audioFixtures, file), join(folder, file));
  }
  return (await ok(api.uploads.$post({ json: { import: name } }))).id;
}

/**
 * Books with an audiobook: one whose only form is the audiobook, with a
 * page count too, and one that also has a PDF.
 */
export async function addAudiobooks(
  server: TestApp,
  { admin }: Pick<Library, "admin">,
) {
  const { api } = admin;
  const only = await ok(
    api.books.$post({
      json: {
        title: "Audio Only Form",
        authors: ["Ada Author"],
        pageCount: 300,
        upload: await stageAudiobook(server, api, "Two Files", [
          "01 one.mp3",
          "02 two.mp3",
        ]),
      },
    }),
  );
  const withPdf = await ok(
    api.books.$post({
      json: {
        title: "Audio And PDF",
        authors: ["Ada Author"],
        pageCount: 200,
        upload: await stageAudiobook(server, api, "Second Files", [
          "chaptered.mp3",
        ]),
      },
    }),
  );
  await addPdf(api, withPdf.id);
  return { only: only.id, withPdf: withPdf.id };
}
