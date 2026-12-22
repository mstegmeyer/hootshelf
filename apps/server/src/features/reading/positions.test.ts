import { describe, expect, it } from "vitest";
import type { Clock } from "../../clock.ts";
import { readingPosition } from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { testClock } from "../../test/clock.ts";
import { buildEpub } from "../../test/epub.ts";
import type { Position } from "./positions.ts";

async function setup(clock?: Clock) {
  const app = createTestApp({}, { clock });
  const adminToken = await app.setupAdmin();
  const as = (token: string) => {
    const call = async (path: string, method = "GET", body?: unknown) => {
      const res = await app.request(`/api/v1${path}`, { method, token, body });
      const text = await res.text();
      return { status: res.status, body: text ? JSON.parse(text) : null };
    };
    return {
      call,
      put: (fileId: string, body: unknown) =>
        call(`/reading/positions/${fileId}`, "PUT", body),
      list: () => call("/reading/positions"),
      get: (fileId: string) => call(`/reading/positions/${fileId}`),
    };
  };
  const admin = as(adminToken);
  /** An upload of an EPUB with the title. */
  const upload = (title: string) =>
    app.upload(adminToken, [
      { name: "book.epub", bytes: buildEpub({ title }) },
    ]);
  const addEpub = async (title: string) => {
    const added = await admin.call("/books", "POST", {
      title,
      upload: await upload(title),
    });
    if (added.status !== 201) throw new Error(JSON.stringify(added.body));
    const bookId = added.body.id as string;
    const fileId = (await admin.call(`/books/${bookId}`)).body.files[0]
      .id as string;
    return { bookId, fileId };
  };
  const addMember = async () => {
    const created = await admin.call("/users", "POST", {
      name: "Member",
      email: "member@example.com",
      password: "password123",
    });
    const { token } = await app.signIn("member@example.com", "password123");
    return { ...as(token ?? ""), id: created.body.id as string };
  };
  return { ...app, admin, upload, addEpub, addMember };
}

const at = (reachedAt: number, fraction = 0.25) => ({
  locator: `{"href":"ch1.xhtml","n":${reachedAt}}`,
  fraction,
  reachedAt,
});

describe("reading positions", () => {
  it("keeps one position per person and file, visible only to its owner", async () => {
    const { admin, addEpub, addMember } = await setup();
    const { bookId, fileId } = await addEpub("Dune");
    const member = await addMember();
    const res = await admin.put(fileId, at(1000));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ fileId, bookId, ...at(1000), revision: 1 });
    expect((await admin.list()).body).toEqual({
      items: [{ fileId, bookId, ...at(1000), revision: 1 }],
      nextCursor: null,
      total: 1,
      serverTime: expect.any(Number),
      revision: 1,
    });
    expect((await member.list()).body.items).toEqual([]);
    await member.put(fileId, at(5000, 0.9));
    expect((await admin.list()).body.items[0].fraction).toBe(0.25);
  });

  it("reads one position, only the person's own", async () => {
    const { admin, addEpub, addMember } = await setup();
    const { bookId, fileId } = await addEpub("Dune");
    const member = await addMember();
    expect((await admin.get(fileId)).status).toBe(404);
    await admin.put(fileId, at(1000));
    expect((await admin.get(fileId)).body).toEqual({
      fileId,
      bookId,
      ...at(1000),
      revision: 1,
    });
    const other = await member.get(fileId);
    expect(other.status).toBe(404);
    expect(other.body.error.code).toBe("not_found");
  });

  it("keeps the later position whichever arrives last", async () => {
    const { admin, addEpub } = await setup();
    const { fileId } = await addEpub("Dune");
    await admin.put(fileId, at(2000, 0.5));
    const late = await admin.put(fileId, at(1000, 0.1));
    expect(late.status).toBe(200);
    expect(late.body).toMatchObject({ fraction: 0.5, reachedAt: 2000 });
    expect((await admin.list()).body.items).toHaveLength(1);
  });

  it("leaves the stored position alone when the time is the same", async () => {
    const { admin, addEpub } = await setup();
    const { fileId } = await addEpub("Dune");
    await admin.put(fileId, at(1000, 0.3));
    const again = await admin.put(fileId, {
      ...at(1000, 0.7),
      locator: "other",
    });
    expect(again.body).toMatchObject({ fraction: 0.3, reachedAt: 1000 });
  });

  it("counts a time in the future as now", async () => {
    const { admin, addEpub } = await setup();
    const { fileId } = await addEpub("Dune");
    const before = Date.now();
    const res = await admin.put(fileId, at(before + 86_400_000));
    expect(res.body.reachedAt).toBeGreaterThanOrEqual(before);
    expect(res.body.reachedAt).toBeLessThanOrEqual(Date.now());
  });

  it("takes now from the server's clock", async () => {
    const clock = testClock(Date.UTC(2026, 11, 1));
    const { admin, addEpub } = await setup(clock);
    const { fileId } = await addEpub("Dune");
    const res = await admin.put(fileId, at(Date.UTC(2026, 11, 2)));
    expect(res.body.reachedAt).toBe(Date.UTC(2026, 11, 1));
    clock.advance(1000);
    const later = await admin.put(fileId, at(Date.UTC(2026, 11, 2), 0.5));
    expect(later.body.reachedAt).toBe(Date.UTC(2026, 11, 1) + 1000);
  });

  it("stores a time of zero but lets any later one win", async () => {
    const { admin, addEpub } = await setup();
    const { fileId } = await addEpub("Dune");
    expect((await admin.put(fileId, at(0, 0.8))).body.reachedAt).toBe(0);
    expect((await admin.put(fileId, at(1, 0.2))).body.fraction).toBe(0.2);
  });

  it("refuses a file that does not exist", async () => {
    const { admin } = await setup();
    const res = await admin.put(crypto.randomUUID(), at(1000));
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("not_found");
  });

  it("refuses a fraction outside 0 to 1 and a locator over 65536 characters", async () => {
    const { admin, addEpub } = await setup();
    const { fileId } = await addEpub("Dune");
    for (const body of [
      at(1000, 1.2),
      at(1000, -0.1),
      { ...at(1000), locator: "" },
      { ...at(1000), locator: "x".repeat(65_537) },
      { ...at(1000), reachedAt: -1 },
    ]) {
      const res = await admin.put(fileId, body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("validation_failed");
    }
    expect(
      (await admin.put(fileId, { ...at(1000), locator: "not json" })).status,
    ).toBe(200);
    const long = { ...at(2000), locator: "x".repeat(65_536) };
    expect((await admin.put(fileId, long)).body.locator).toBe(long.locator);
  });

  it("lists newest first, in pages", async () => {
    const { admin, addEpub } = await setup();
    for (const [title, reachedAt] of [
      ["One", 1000],
      ["Two", 3000],
      ["Three", 2000],
    ] as const) {
      const { fileId } = await addEpub(title);
      await admin.put(fileId, at(reachedAt));
    }
    const first = await admin.call("/reading/positions?limit=2");
    expect(first.body.items.map((p: Position) => p.reachedAt)).toEqual([
      3000, 2000,
    ]);
    const rest = await admin.call(
      `/reading/positions?limit=2&cursor=${first.body.nextCursor}`,
    );
    expect(rest.body.items.map((p: Position) => p.reachedAt)).toEqual([1000]);
    expect(rest.body.nextCursor).toBeNull();
  });

  it("pages through positions with the same time, each once, ordered by file", async () => {
    const { admin, addEpub } = await setup();
    const ids = [
      (await addEpub("One")).fileId,
      (await addEpub("Two")).fileId,
    ].sort();
    for (const fileId of ids) await admin.put(fileId, at(1000));
    const first = await admin.call("/reading/positions?limit=1");
    expect(first.body.items.map((p: Position) => p.fileId)).toEqual([ids[0]]);
    const rest = await admin.call(
      `/reading/positions?limit=1&cursor=${first.body.nextCursor}`,
    );
    expect(rest.body.items.map((p: Position) => p.fileId)).toEqual([ids[1]]);
    expect(rest.body.nextCursor).toBeNull();
  });

  it("keeps the position when the file is replaced and drops it with the file", async () => {
    const { admin, addEpub, upload, db } = await setup();
    const { bookId, fileId } = await addEpub("Dune");
    await admin.put(fileId, at(1000));
    const replaced = await admin.call(`/books/${bookId}/files`, "POST", {
      upload: await upload("Dune, revised"),
      replace: true,
    });
    expect(replaced.status).toBe(201);
    expect((await admin.list()).body.items).toHaveLength(1);
    await admin.call(`/files/${fileId}`, "DELETE");
    expect(db.select().from(readingPosition).all()).toEqual([]);
  });

  it("drops a member's positions when the member is removed", async () => {
    const { admin, addEpub, addMember, db } = await setup();
    const { fileId } = await addEpub("Dune");
    const member = await addMember();
    await member.put(fileId, at(1000));
    expect(db.select().from(readingPosition).all()).toHaveLength(1);
    await admin.call(`/users/${member.id}`, "DELETE");
    expect(db.select().from(readingPosition).all()).toEqual([]);
  });

  it("tells the server's now with the list", async () => {
    const clock = testClock(Date.UTC(2026, 11, 1));
    const { admin } = await setup(clock);
    expect((await admin.list()).body.serverTime).toBe(Date.UTC(2026, 11, 1));
    expect(
      (await admin.call("/reading/positions?since=0")).body.serverTime,
    ).toBe(Date.UTC(2026, 11, 1));
  });

  it("raises the revision with every change, and not with a late request", async () => {
    const { admin, addEpub } = await setup();
    const dune = (await addEpub("Dune")).fileId;
    const momo = (await addEpub("Momo")).fileId;
    expect((await admin.put(dune, at(1000))).body.revision).toBe(1);
    expect((await admin.put(momo, at(1000))).body.revision).toBe(2);
    expect((await admin.put(dune, at(2000))).body.revision).toBe(3);
    expect((await admin.put(dune, at(1500))).body.revision).toBe(3);
  });

  it("tells the highest revision it ever gave with the list, whoever has it", async () => {
    const { admin, addEpub, addMember } = await setup();
    const { fileId } = await addEpub("Dune");
    const momo = (await addEpub("Momo")).fileId;
    const member = await addMember();
    expect((await admin.list()).body.revision).toBe(0);
    await admin.put(fileId, at(1000));
    await member.put(momo, at(1000));
    expect((await admin.list()).body.revision).toBe(2);
    await admin.call(`/files/${momo}`, "DELETE");
    const since = await admin.call("/reading/positions?since=2");
    expect(since.body).toMatchObject({ items: [], revision: 2 });
  });

  it("lists only what changed since a revision, oldest change first", async () => {
    const { admin, addEpub } = await setup();
    const dune = (await addEpub("Dune")).fileId;
    const momo = (await addEpub("Momo")).fileId;
    await admin.put(dune, at(1000));
    await admin.put(momo, at(500));
    await admin.put(dune, at(3000));
    const all = await admin.call("/reading/positions?since=0");
    expect(all.body.items.map((p: Position) => [p.fileId, p.revision])).toEqual(
      [
        [momo, 2],
        [dune, 3],
      ],
    );
    const later = await admin.call("/reading/positions?since=2");
    expect(later.body.items.map((p: Position) => p.fileId)).toEqual([dune]);
    expect([all.body.total, later.body.total]).toEqual([2, 1]);
    expect((await admin.call("/reading/positions?since=3")).body.items).toEqual(
      [],
    );
  });

  it("pages what changed, and shows a change made meanwhile on a later page", async () => {
    const { admin, addEpub } = await setup();
    const ids: string[] = [];
    for (const title of ["One", "Two", "Three"]) {
      const { fileId } = await addEpub(title);
      ids.push(fileId);
      await admin.put(fileId, at(1000));
    }
    const first = await admin.call("/reading/positions?since=0&limit=2");
    expect(first.body.items.map((p: Position) => p.fileId)).toEqual([
      ids[0],
      ids[1],
    ]);
    await admin.put(ids[0] ?? "", at(2000));
    const rest = await admin.call(
      `/reading/positions?since=0&limit=2&cursor=${first.body.nextCursor}`,
    );
    expect(rest.body.items.map((p: Position) => p.fileId)).toEqual([
      ids[2],
      ids[0],
    ]);
    expect(rest.body.nextCursor).toBeNull();
  });

  it("lists only the person's own changes since a revision", async () => {
    const { admin, addEpub, addMember } = await setup();
    const { fileId } = await addEpub("Dune");
    const member = await addMember();
    await member.put(fileId, at(1000));
    expect((await admin.call("/reading/positions?since=0")).body.items).toEqual(
      [],
    );
    expect(
      (await member.call("/reading/positions?since=0")).body.items,
    ).toHaveLength(1);
  });

  it("never gives a revision again after the position that had it went", async () => {
    const { admin, addEpub } = await setup();
    const dune = (await addEpub("Dune")).fileId;
    const momo = (await addEpub("Momo")).fileId;
    await admin.put(dune, at(1000));
    await admin.put(momo, at(1000));
    await admin.call(`/files/${momo}`, "DELETE");
    expect((await admin.put(dune, at(2000))).body.revision).toBe(3);
  });

  it("refuses a revision below zero", async () => {
    const { admin } = await setup();
    const res = await admin.call("/reading/positions?since=-1");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("validation_failed");
  });
});
