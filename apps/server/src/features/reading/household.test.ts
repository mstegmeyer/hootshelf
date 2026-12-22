import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { book } from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { bareBook } from "../../test/books.ts";
import { testClock } from "../../test/clock.ts";
import { clientToday as today } from "../../test/dates.ts";
import { setup } from "./test-setup.ts";

describe("household reading", () => {
  it("shows the other members' current status", async () => {
    const { addBook, finish, addMember, call } = await setup();
    const book = await addBook({ title: "Dune", copy: {} });
    const ben = await addMember("Ben", "ben@example.com");
    const cleo = await addMember("Cleo", "cleo@example.com");
    await finish(book, "2026-01-01");
    await ben.finish(book, "2024-08-03");
    await ben.setStatus(book, "reading");
    await cleo.finish(book, "2024-08-10");

    expect((await call(`/reading/books/${book}/household`)).body).toMatchObject(
      {
        items: [
          { user: { name: "Ben" }, status: "reading", startedOn: today() },
          { user: { name: "Cleo" }, status: "read", endedOn: "2024-08-10" },
        ],
      },
    );
  });
});

describe("household activity", () => {
  it("lists started, finished, abandoned and added events across members newest first", async () => {
    const clock = testClock(Date.UTC(2026, 2, 1, 14, 30));
    const app = createTestApp({}, { clock });
    const adminToken = await app.setupAdmin();
    const as = (token: string) => ({
      call: async (path: string, method = "GET", body?: unknown) => {
        const res = await app.request(`/api/v1${path}`, {
          method,
          token,
          body,
        });
        return { status: res.status, body: await res.json() };
      },
    });
    const admin = as(adminToken);
    await admin.call("/users", "POST", {
      name: "Ben",
      email: "ben@example.com",
      password: "password123",
    });
    const ben = as(
      (await app.signIn("ben@example.com", "password123")).token ?? "",
    );

    // Mara adds Dune on 2026-03-01 (from clock)
    const duneRes = await admin.call("/books", "POST", {
      title: "Dune",
      authors: ["Frank Herbert"],
      copy: {},
    });
    const duneId = duneRes.body.id as string;

    // Ben adds The Hobbit on 2026-03-01
    const hobbitRes = await ben.call("/books", "POST", {
      title: "The Hobbit",
      authors: ["J.R.R. Tolkien"],
      copy: {},
    });
    const hobbitId = hobbitRes.body.id as string;

    // Book without createdBy is not emitted as an added event
    const orphanId = bareBook(app.db, { title: "Orphan" });
    app.db
      .update(book)
      .set({ createdBy: null })
      .where(eq(book.id, orphanId))
      .run();

    // The readers log days after the books were added
    clock.set(Date.UTC(2026, 2, 5, 14, 30));

    // Ben starts and finishes Dune on 2026-03-03 and leaves a review
    await ben.call(`/reading/books/${duneId}`, "PUT", {
      status: "reading",
      date: "2026-03-03",
    });
    await ben.call(`/reading/books/${duneId}/finish`, "POST", {
      date: "2026-03-03",
    });
    await ben.call(`/reading/books/${duneId}/review`, "PUT", {
      rating: 5,
      note: "Unforgettable desert epic.",
    });

    // Mara starts The Hobbit on 2026-03-02 and abandons it on 2026-03-04
    await admin.call(`/reading/books/${hobbitId}`, "PUT", {
      status: "reading",
      date: "2026-03-02",
    });
    await admin.call(`/reading/books/${hobbitId}`, "PUT", {
      status: "abandoned",
      date: "2026-03-04",
    });

    // Undated finish is excluded
    await ben.call(`/reading/books/${orphanId}/finish`, "POST", { date: null });

    const res = await admin.call("/reading/household/activity");
    expect(res.status).toBe(200);
    const items = res.body.items as Array<{
      kind: string;
      day: string;
      at: number | null;
      own: boolean;
      rating: number | null;
      note: string | null;
      bookCount: number;
      books: Array<{ id: string; title: string }>;
      user: { name: string };
      book: { id: string; title: string; authors: string[] };
    }>;

    expect(res.body.total).toBe(6);
    expect(
      items.map((e) => [e.day, e.kind, e.user.name, e.book.title, e.own]),
    ).toEqual([
      ["2026-03-04", "abandoned", "Admin", "The Hobbit", true],
      ["2026-03-03", "finished", "Ben", "Dune", false],
      ["2026-03-03", "started", "Ben", "Dune", false],
      ["2026-03-02", "started", "Admin", "The Hobbit", true],
      ...items
        .slice(4)
        .map((e) => [e.day, e.kind, e.user.name, e.book.title, e.own]),
    ]);
    // Rating and note appear on finished, not on started
    expect(items[1]).toMatchObject({
      kind: "finished",
      rating: 5,
      note: "Unforgettable desert epic.",
    });
    expect(items[2]).toMatchObject({
      kind: "started",
      rating: null,
      note: null,
    });

    const addedEvents = items.filter((e) => e.kind === "added");
    expect(addedEvents).toHaveLength(2);
    expect(
      addedEvents.every((e) => e.at === Date.UTC(2026, 2, 1, 14, 30)),
    ).toBe(true);
    expect(addedEvents.map((e) => e.user.name).sort()).toEqual([
      "Admin",
      "Ben",
    ]);

    // From Ben's perspective, own flags flip
    const benRes = await ben.call("/reading/household/activity");
    expect(benRes.status).toBe(200);
    const benFirst = benRes.body.items[0];
    expect(benFirst.own).toBe(false);
    expect(benRes.body.items[1].own).toBe(true);
  });

  it("paginates stably across event kinds with a cursor", async () => {
    const app = createTestApp(
      {},
      { clock: { now: () => Date.UTC(2026, 4, 10, 12, 0) } },
    );
    const adminToken = await app.setupAdmin();
    const call = async (path: string, method = "GET", body?: unknown) => {
      const res = await app.request(`/api/v1${path}`, {
        method,
        token: adminToken,
        body,
      });
      return { status: res.status, body: await res.json() };
    };

    const b1 = (await call("/books", "POST", { title: "Book 1", copy: {} }))
      .body.id as string;
    const b2 = (await call("/books", "POST", { title: "Book 2", copy: {} }))
      .body.id as string;
    await call(`/reading/books/${b1}`, "PUT", {
      status: "reading",
      date: "2026-05-10",
    });
    await call(`/reading/books/${b1}/finish`, "POST", { date: "2026-05-10" });
    await call(`/reading/books/${b2}`, "PUT", {
      status: "reading",
      date: "2026-05-10",
    });
    await call(`/reading/books/${b2}`, "PUT", {
      status: "abandoned",
      date: "2026-05-10",
    });

    const full = await call("/reading/household/activity?limit=50");
    expect(full.status).toBe(200);
    // 2 books added by the same user on the same day group into 1 added event
    expect(full.body.total).toBe(5);
    const added = full.body.items.find(
      (e: { kind: string }) => e.kind === "added",
    );
    expect(added.bookCount).toBe(2);
    expect(added.books).toHaveLength(2);

    const collected: Array<{ id: string; kind: string }> = [];
    let cursor: string | null = null;
    do {
      const qs = cursor ? `?limit=2&cursor=${cursor}` : "?limit=2";
      const page = await call(`/reading/household/activity${qs}`);
      expect(page.status).toBe(200);
      expect(page.body.total).toBe(5);
      collected.push(...page.body.items);
      cursor = page.body.nextCursor;
    } while (cursor);

    expect(collected.map((e) => `${e.kind}:${e.id}`)).toEqual(
      full.body.items.map(
        (e: { id: string; kind: string }) => `${e.kind}:${e.id}`,
      ),
    );

    const bad = await call("/reading/household/activity?cursor=not-valid");
    expect(bad.status).toBe(400);
  });

  it("groups added books by the day in the client's time zone", async () => {
    const clock = testClock(Date.UTC(2026, 0, 10, 0, 30));
    const app = createTestApp({}, { clock });
    const token = await app.setupAdmin();
    const call = async (path: string, body?: unknown) => {
      const res = await app.request(`/api/v1${path}`, {
        method: body ? "POST" : "GET",
        token,
        body,
      });
      return { status: res.status, body: await res.json() };
    };
    // 23:30 on 9 January in the Azores (UTC-1 in winter).
    await call("/books", { title: "Late", copy: {} });
    // 01:30 on 10 January there.
    clock.set(Date.UTC(2026, 0, 10, 2, 30));
    await call("/books", { title: "Early", copy: {} });
    // 00:30 on 10 July there, in summer time (UTC+0): a fixed winter
    // offset would put it on 9 July.
    clock.set(Date.UTC(2026, 6, 10, 0, 30));
    await call("/books", { title: "Summer", copy: {} });

    const added = (query: string) =>
      call(`/reading/household/activity${query}`).then(({ body }) =>
        (
          body.items as Array<{
            id: string;
            day: string;
            books: { title: string }[];
          }>
        ).map((e) => [e.day, e.books.map((b) => b.title)]),
      );

    expect(await added("")).toEqual([
      ["2026-07-10", ["Summer"]],
      ["2026-01-10", ["Early", "Late"]],
    ]);
    expect(await added("?timeZone=Atlantic/Azores")).toEqual([
      ["2026-07-10", ["Summer"]],
      ["2026-01-10", ["Early"]],
      ["2026-01-09", ["Late"]],
    ]);

    const paged = await call(
      "/reading/household/activity?timeZone=Atlantic/Azores&limit=2",
    );
    expect(paged.body.total).toBe(3);
    const rest = await call(
      `/reading/household/activity?timeZone=Atlantic/Azores&limit=2&cursor=${paged.body.nextCursor}`,
    );
    expect(rest.body.items.map((e: { day: string }) => e.day)).toEqual([
      "2026-01-09",
    ]);

    const unknown = await call(
      "/reading/household/activity?timeZone=Mars/Base",
    );
    expect(unknown.status).toBe(400);
    expect(unknown.body.error.code).toBe("validation_failed");
  });

  it("runs the same number of statements however many added events a page holds", async () => {
    const clock = testClock(Date.UTC(2026, 0, 1, 12));
    const app = createTestApp({}, { clock });
    const token = await app.setupAdmin();
    const prepare = vi.spyOn(app.db.$client, "prepare");
    const statements = async (days: number, limit: number) => {
      for (let day = 0; day < days; day += 1) {
        clock.set(Date.UTC(2026, 0, 1 + day, 12));
        for (const n of [1, 2]) {
          await app.request("/api/v1/books", {
            method: "POST",
            token,
            body: { title: `Book ${day}-${n}`, copy: {} },
          });
        }
      }
      prepare.mockClear();
      const res = await app.request(
        `/api/v1/reading/household/activity?limit=${limit}&timeZone=Atlantic/Azores`,
        { token },
      );
      const body = await res.json();
      expect(body.items).toHaveLength(Math.min(days, limit));
      expect(body.total).toBe(days);
      expect(body.items[0].books).toHaveLength(2);
      return prepare.mock.calls.length;
    };
    const few = await statements(2, 50);
    const many = await statements(30, 50);
    expect(many).toBe(few);
  });

  it("lists other household members' currently reading books", async () => {
    const { addBook, addMember, setStatus, call } = await setup();
    const ben = await addMember("Ben", "ben@example.com");
    const theo = await addMember("Theo", "theo@example.com");

    const dune = await addBook({ title: "Dune", copy: {} });
    const hobbit = await addBook({ title: "The Hobbit", copy: {} });
    const sapiens = await addBook({ title: "Sapiens", copy: {} });

    await setStatus(dune, "reading", "2026-03-01");
    await ben.setStatus(hobbit, "reading", "2026-03-02");
    await theo.setStatus(sapiens, "reading", "2026-03-03");
    await ben.setStatus(dune, "want", "2026-03-01");

    const res = await call("/reading/household/current");
    expect(res.status).toBe(200);
    expect(
      res.body.items.map(
        (item: { user: { name: string }; book: { title: string } }) => [
          item.user.name,
          item.book.title,
        ],
      ),
    ).toEqual([
      ["Theo", "Sapiens"],
      ["Ben", "The Hobbit"],
    ]);
  });
});
