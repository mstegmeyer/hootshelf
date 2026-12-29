import { createHash } from "node:crypto";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { appPassword, user } from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { testClock } from "../../test/clock.ts";
import { buildEpub } from "../../test/epub.ts";

const md5 = (data: string | Uint8Array) =>
  createHash("md5").update(data).digest("hex");

/** KOReader's "binary" digest, frontend/util.lua util.partialMD5. */
const binaryDigest = (bytes: Uint8Array) => {
  const hash = createHash("md5");
  for (let i = -1; i <= 10; i++) {
    const at = i < 0 ? 0 : 1024 * 4 ** i;
    if (at >= bytes.length) break;
    hash.update(bytes.subarray(at, at + 1024));
  }
  return hash.digest("hex");
};

/**
 * The headers of plugins/kosync.koplugin/KOSyncClient.lua lines 30-35; the key
 * is `md5(password)` (main.lua lines 568 and 606). Line numbers are those of
 * KOReader v2026.07.1.
 */
const koreaderHeaders = (email: string, password: string) => ({
  accept: "application/vnd.koreader.v1+json",
  "x-auth-user": email,
  "x-auth-key": md5(password),
});

const noon = Date.parse("2026-03-10T12:00:00Z");

async function setup(env: Record<string, string> = {}) {
  const clock = testClock(noon);
  const app = createTestApp(env, { clock });
  const adminToken = await app.setupAdmin();

  const as = async (token: string, email: string) => {
    const call = async (path: string, method = "GET", body?: unknown) => {
      const res = await app.request(`/api/v1${path}`, { method, token, body });
      return {
        status: res.status,
        body: res.status === 204 ? null : await res.json(),
      };
    };
    const created = await call("/account/app-passwords", "POST", {
      name: "Reader",
    });
    const secret: string = created.body.secret;
    const passwordId: string = created.body.appPassword.id;
    const headers = koreaderHeaders(email, secret);

    /**
     * main.lua lines 738-759 and KOSyncClient.lua lines 127-133: the body of a
     * push, `progress` as a string.
     */
    const push = async (
      document: string,
      percentage: number,
      {
        progress = `/body/DocFragment[${Math.ceil(percentage * 20)}].0`,
        device = "Kobo Libra 2",
        deviceId = "A1B2C3",
      } = {},
    ) => {
      // So each push is later than the one before.
      clock.advance(1000);
      return app.request("/kosync/syncs/progress", {
        method: "PUT",
        headers,
        body: { document, progress, percentage, device, device_id: deviceId },
      });
    };
    const pull = async (document: string) => {
      const res = await app.request(`/kosync/syncs/progress/${document}`, {
        headers,
      });
      expect(res.status).toBe(200);
      return res.json();
    };

    const addBook = async (
      title: string,
      input: Record<string, unknown> = {},
      authors = ["Jane Austen"],
    ) => {
      const upload = await app.upload(token, [
        { name: "b.epub", bytes: buildEpub({ title, authors }) },
      ]);
      const book = await call("/books", "POST", {
        title,
        authors,
        pageCount: 300,
        ...input,
        upload,
      });
      expect(book.status).toBe(201);
      const file = book.body.files[0];
      const bytes = new Uint8Array(
        await (await app.request(file.url, { token })).arrayBuffer(),
      );
      return {
        id: book.body.id as string,
        fileId: file.id as string,
        path: file.path as string,
        digest: binaryDigest(bytes),
      };
    };
    const state = async (bookId: string) =>
      (await call(`/reading/books/${bookId}`)).body;
    const position = async (fileId: string) =>
      (await call("/reading/positions")).body.items.find(
        (item: { fileId: string }) => item.fileId === fileId,
      );
    const passwords = async () =>
      (await call("/account/app-passwords")).body.items;

    return {
      token,
      call,
      secret,
      passwordId,
      headers,
      push,
      pull,
      addBook,
      state,
      position,
      passwords,
    };
  };

  const admin = await as(adminToken, "admin@example.com");
  const addMember = async (email: string) => {
    await admin.call("/users", "POST", {
      name: "Member",
      email,
      password: "password123",
    });
    const { token } = await app.signIn(email, "password123");
    return as(token ?? "", email);
  };
  const signIn = (email: string, password: string) =>
    app.request("/kosync/users/auth", {
      headers: koreaderHeaders(email, password),
    });

  return { app, clock, admin, addMember, signIn };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("signing in from KOReader", () => {
  // api.json: authorize expects 200 or 401.
  it("accepts the app password as shown, with or without spaces", async () => {
    const { admin, signIn } = await setup();
    expect(admin.secret).toMatch(/^[a-km-np-z2-9]{20}$/);
    const spaced = admin.secret.replace(/(.{4})(?!$)/g, "$1 ");
    for (const password of [admin.secret, spaced]) {
      const res = await signIn("admin@example.com", password);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ authorized: "OK" });
    }
    expect((await signIn("Admin@Example.com", admin.secret)).status).toBe(200);
  });

  it("refuses a wrong or revoked password with a message", async () => {
    const { admin, signIn } = await setup();
    for (const password of [
      "password123",
      admin.secret.toUpperCase(),
      `${admin.secret}x`,
    ]) {
      const res = await signIn("admin@example.com", password);
      expect(res.status).toBe(401);
      expect((await res.json()).message).toContain("Wrong e-mail or app");
    }
    await admin.call(`/account/app-passwords/${admin.passwordId}`, "DELETE");
    expect((await signIn("admin@example.com", admin.secret)).status).toBe(401);
  });

  it("refuses an older password, which still downloads", async () => {
    const { app, admin, signIn } = await setup();
    const old = "Zk3_oLd-PassWord_from-before_0123";
    app.db
      .update(appPassword)
      .set({
        hash: createHash("sha256").update(old).digest("hex"),
        keyHashes: null,
      })
      .where(eq(appPassword.id, admin.passwordId))
      .run();

    expect((await signIn("admin@example.com", old)).status).toBe(401);
    const opds = await app.request("/opds", { headers: basic(old) });
    expect(opds.status).toBe(200);
    expect((await admin.passwords())[0].syncs).toBe(false);
  });

  it("downloads with a new password, with or without spaces", async () => {
    const { app, admin } = await setup();
    const spaced = admin.secret.replace(/(.{4})(?!$)/g, "$1 ");
    for (const password of [admin.secret, spaced]) {
      const res = await app.request("/opds", { headers: basic(password) });
      expect(res.status).toBe(200);
    }
    expect((await admin.passwords())[0].syncs).toBe(true);
  });

  it("limits wrong tries together with the other sign-ins", async () => {
    const { app, admin, signIn } = await setup();
    for (let i = 0; i < 5; i++) {
      await signIn("admin@example.com", "wrong");
      await app.request("/opds", { headers: basic("wrong") });
    }
    const res = await signIn("admin@example.com", admin.secret);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBeTruthy();
  });

  // api.json: register expects 201 or 402; main.lua shows `message`.
  it("registers nobody", async () => {
    const { app } = await setup();
    const before = app.db.select().from(user).all().length;
    const res = await app.request("/kosync/users/create", {
      method: "POST",
      body: { username: "new@example.com", password: md5("password123") },
    });
    expect(res.status).toBe(402);
    expect((await res.json()).message).toBeTruthy();
    expect(app.db.select().from(user).all()).toHaveLength(before);
  });

  it("gives demo accounts no way to sync", async () => {
    const app = createTestApp({ DEMO: "on" });
    await app.setupAdmin("demo@example.com");
    const res = await app.request("/kosync/users/auth", {
      headers: koreaderHeaders("demo@example.com", "password123"),
    });
    expect(res.status).toBe(401);
  });

  it("keeps each person's password to their own reading", async () => {
    const { admin, addMember, signIn } = await setup();
    const member = await addMember("member@example.com");
    const book = await admin.addBook("Emma");
    expect((await signIn("member@example.com", admin.secret)).status).toBe(401);

    await admin.push(book.digest, 0.5);
    expect((await admin.state(book.id)).current.status).toBe("reading");
    expect((await member.state(book.id)).current).toBeNull();
    expect(await member.pull(book.digest)).toEqual({});
  });
});

const basic = (password: string) => ({
  authorization: `Basic ${Buffer.from(`admin@example.com:${password}`).toString("base64")}`,
});

describe("which book a push is about", () => {
  it("answers a push and returns it to the next pull", async () => {
    const { admin, clock } = await setup();
    const book = await admin.addBook("Emma");
    const res = await admin.push(book.digest, 0.25);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      document: book.digest,
      timestamp: Math.floor(clock.now() / 1000),
    });
    expect(await admin.pull(book.digest)).toEqual({
      document: book.digest,
      percentage: 0.25,
      progress: "/body/DocFragment[5].0",
      device: "Kobo Libra 2",
      device_id: "A1B2C3",
      timestamp: Math.floor(clock.now() / 1000),
    });
  });

  it("still knows a file whose metadata was rewritten since", async () => {
    const { admin } = await setup();
    const book = await admin.addBook("Emma");
    const before = book.digest;
    await admin.call(`/books/${book.id}`, "PATCH", {
      title: "Emma, a novel in three volumes",
    });
    await admin.push(before, 0.3);
    expect((await admin.state(book.id)).current.status).toBe("reading");
    expect((await admin.pull(before)).percentage).toBe(0.3);
  });

  it("knows a book by the names it can be downloaded under", async () => {
    const { admin } = await setup();
    const book = await admin.addBook("Emma");
    await admin.push(md5("Emma.epub"), 0.1);
    expect((await admin.pull(md5("Jane Austen - Emma.epub"))).percentage).toBe(
      0.1,
    );
    expect((await admin.state(book.id)).current.status).toBe("reading");

    await admin.call(`/books/${book.id}`, "PATCH", { title: "Persuasion" });
    for (const name of ["Persuasion.epub", "Emma.epub"]) {
      expect((await admin.pull(md5(name))).percentage).toBe(0.1);
    }
  });

  it("stores only the time of a book it does not know", async () => {
    const { app, admin, clock } = await setup();
    const book = await admin.addBook("Emma");
    const res = await admin.push(md5("Somebody else's diary.epub"), 0.5);
    expect(res.status).toBe(200);
    expect((await admin.passwords())[0].unknownBookAt).toBe(clock.now());
    expect(await admin.pull(md5("Somebody else's diary.epub"))).toEqual({});
    expect((await admin.state(book.id)).current).toBeNull();
    expect(
      app.db.$client.prepare("select count(*) as n from kosync_place").get(),
    ).toEqual({ n: 0 });

    await admin.push(book.digest, 0.1);
    expect((await admin.passwords())[0].unknownBookAt).toBeNull();
  });

  it("does not guess between two books with the same name", async () => {
    const { admin, clock } = await setup();
    const first = await admin.addBook("Poems", {}, ["Emily Dickinson"]);
    const second = await admin.addBook("Poems", {}, ["John Keats"]);
    await admin.push(md5("Poems.epub"), 0.5);
    expect((await admin.state(first.id)).current).toBeNull();
    expect((await admin.state(second.id)).current).toBeNull();
    expect((await admin.passwords())[0].unknownBookAt).toBe(clock.now());
    expect(await admin.pull(md5("Poems.epub"))).toEqual({});

    await admin.push(md5("John Keats - Poems.epub"), 0.5);
    expect((await admin.state(second.id)).current.status).toBe("reading");
  });
});

describe("what a push does to the reading", () => {
  const today = "2026-03-10";

  it("starts an unread book and logs the page reached", async () => {
    const { admin } = await setup();
    const book = await admin.addBook("Emma");
    await admin.push(book.digest, 0.25);
    const { current } = await admin.state(book.id);
    expect(current).toMatchObject({
      status: "reading",
      startedOn: today,
      page: 76,
    });
    expect(await admin.position(book.fileId)).toMatchObject({
      locator: "koreader",
      fraction: 0.25,
    });
  });

  it.each(["want", "abandoned"])("picks up a %s book", async (status) => {
    const { admin } = await setup();
    const book = await admin.addBook("Emma");
    await admin.call(`/reading/books/${book.id}`, "PUT", {
      status: status === "want" ? "want" : "reading",
      date: "2026-03-01",
    });
    if (status === "abandoned") {
      await admin.call(`/reading/books/${book.id}`, "PUT", {
        status,
        date: "2026-03-02",
      });
    }
    await admin.push(book.digest, 0.4);
    const state = await admin.state(book.id);
    expect(state.current).toMatchObject({
      status: "reading",
      startedOn: status === "want" ? today : "2026-03-01",
      endedOn: null,
    });
    expect(state.earlier).toEqual([]);
  });

  it("finishes at the last page, once, even when sent again", async () => {
    const { admin } = await setup();
    const book = await admin.addBook("Emma");
    await admin.push(book.digest, 0.5);
    await admin.push(book.digest, 1);
    await admin.push(book.digest, 1);
    await admin.push(book.digest, 1, { deviceId: "OTHER" });
    const state = await admin.state(book.id);
    expect(state.current).toMatchObject({
      status: "read",
      endedOn: today,
      page: 300,
    });
    expect(state.earlier).toEqual([]);
  });

  it("starts a second read-through only in the first 5%", async () => {
    const { admin } = await setup();
    const book = await admin.addBook("Emma");
    await admin.push(book.digest, 1);
    await admin.push(book.digest, 0.4);
    expect((await admin.state(book.id)).current.status).toBe("read");
    expect((await admin.position(book.fileId)).fraction).toBe(0.4);

    await admin.push(book.digest, 0.0501);
    expect((await admin.state(book.id)).current.status).toBe("read");
    await admin.push(book.digest, 0.05);
    const state = await admin.state(book.id);
    expect(state.current.status).toBe("reading");
    expect(state.earlier).toHaveLength(1);
  });

  it("changes nothing when a device repeats its last push", async () => {
    const { admin, clock } = await setup();
    const book = await admin.addBook("Emma");
    await admin.push(book.digest, 0.3);
    await admin.call(`/reading/books/${book.id}`, "DELETE");
    clock.advance(60_000);
    const phone = await admin.call(`/reading/positions/${book.fileId}`, "PUT", {
      locator: "{}",
      fraction: 0.6,
      reachedAt: clock.now(),
    });
    expect(phone.status).toBe(200);
    await admin.push(book.digest, 0.3);
    expect((await admin.position(book.fileId)).fraction).toBe(0.6);
    expect((await admin.state(book.id)).current).toBeNull();
  });

  it("follows the device back but keeps the progress", async () => {
    const { admin } = await setup();
    const book = await admin.addBook("Emma");
    await admin.push(book.digest, 0.5);
    await admin.push(book.digest, 0.2);
    expect((await admin.position(book.fileId)).fraction).toBe(0.2);
    expect((await admin.state(book.id)).current.page).toBe(151);
  });

  it("finishes a book as read as an e-book", async () => {
    const { admin } = await setup();
    const book = await admin.addBook("Emma", { pageCount: null });
    await admin.call(`/books/${book.id}/copies`, "POST", {});
    await admin.push(book.digest, 1);
    expect((await admin.state(book.id)).current).toMatchObject({
      status: "read",
      format: "ebook",
    });
  });

  it("logs no page for a book without a page count", async () => {
    const { admin } = await setup();
    const book = await admin.addBook("Emma", { pageCount: null });
    const { pageCount } = (await admin.call(`/books/${book.id}`)).body;
    await admin.push(book.digest, 0.5);
    const { current } = await admin.state(book.id);
    expect(current.status).toBe("reading");
    expect(current.entries).toHaveLength(pageCount ? 1 : 0);
  });

  it("takes the day from TZ", async () => {
    vi.stubEnv("TZ", "Europe/Berlin");
    const { admin, clock } = await setup();
    const book = await admin.addBook("Emma");
    clock.set(Date.parse("2026-03-10T23:30:00Z"));
    await admin.push(book.digest, 0.2);
    expect((await admin.state(book.id)).current.startedOn).toBe("2026-03-11");
  });

  it("never dates before the start or the latest entry", async () => {
    vi.stubEnv("TZ", "UTC");
    const { admin } = await setup();
    const book = await admin.addBook("Emma");
    const tomorrow = "2026-03-11";
    // As a phone east of the server would record it.
    await admin.call(`/reading/books/${book.id}`, "PUT", {
      status: "reading",
      date: tomorrow,
    });
    await admin.push(book.digest, 0.2);
    await admin.push(book.digest, 1);
    const { current } = await admin.state(book.id);
    expect(current).toMatchObject({ status: "read", endedOn: tomorrow });
    expect(
      current.entries.map((entry: { date: string }) => entry.date),
    ).toEqual([tomorrow, tomorrow]);
  });
});

describe("reading on in Hootshelf", () => {
  const readOn = async (
    { admin, clock }: Awaited<ReturnType<typeof setup>>,
    fileId: string,
    fraction: number,
  ) => {
    clock.advance(60_000);
    await admin.call(`/reading/positions/${fileId}`, "PUT", {
      locator: "{}",
      fraction,
      reachedAt: clock.now(),
    });
  };

  // KOReader jumps to whatever `progress` says (main.lua lines 705-712) and
  // shows page 1 for one it cannot resolve.
  it("sends the place as an XPointer once it moved elsewhere", async () => {
    const t = await setup();
    const book = await t.admin.addBook("Emma");
    await t.admin.push(book.digest, 0.2);
    await readOn(t, book.fileId, 0.6);
    expect(await t.admin.pull(book.digest)).toEqual({
      document: book.digest,
      percentage: 0.6,
      progress: "/body/DocFragment[1]/body/p",
      device: "Hootshelf",
      device_id: "hootshelf",
      timestamp: Math.floor(t.clock.now() / 1000),
    });
  });

  it("gives KOReader's own place only for the file it came from", async () => {
    const { admin } = await setup();
    const book = await admin.addBook("Emma");
    await admin.push(book.digest, 0.2, {
      progress: "/body/DocFragment[7].0",
    });
    expect((await admin.pull(md5("Emma.epub"))).progress).toBe(
      "/body/DocFragment[1]/body/p",
    );
  });

  it("sends nothing rather than a place KOReader cannot go to", async () => {
    const t = await setup();
    const book = await t.admin.addBook("Emma");
    await t.admin.push(book.digest, 0.2);
    await readOn(t, book.fileId, 0.6);
    rmSync(join(t.app.ebookDir, book.path));
    expect(await t.admin.pull(book.digest)).toEqual({});
  });

  it("sends a PDF's page", async () => {
    const t = await setup();
    const upload = await t.app.upload(t.admin.token, [
      {
        name: "b.pdf",
        bytes: new TextEncoder().encode(
          "%PDF-1.7\n1 0 obj << /Type /Pages /Count 200 >> endobj",
        ),
      },
    ]);
    const book = await t.admin.call("/books", "POST", {
      title: "Persuasion",
      authors: ["Jane Austen"],
      upload,
    });
    const digest = md5("Jane Austen - Persuasion.pdf");

    await readOn(t, book.body.files[0].id, 0.5);
    expect(await t.admin.pull(digest)).toMatchObject({ progress: "101" });
  });

  // api.json: `metadata` is optional; main.lua sends it when asked to.
  it("takes a push with metadata and keeps nothing of it", async () => {
    const { admin, app } = await setup();
    const book = await admin.addBook("Emma");
    for (const document of [book.digest, md5("some other book")]) {
      const res = await app.request("/kosync/syncs/progress", {
        method: "PUT",
        headers: admin.headers,
        body: {
          document,
          progress: "12",
          percentage: 0.2,
          device: "Kobo Libra 2",
          device_id: "A1B2C3",
          metadata: {
            filename: "Secret Diary.pdf",
            title: "Secret Diary",
            authors: "Nobody",
          },
        },
      });
      expect(res.status).toBe(200);
    }
    const tables = app.db.$client
      .prepare("select name from sqlite_master where type = 'table'")
      .all() as { name: string }[];
    const stored = tables.map(({ name }) =>
      app.db.$client.prepare(`select * from "${name}"`).all(),
    );
    expect(JSON.stringify(stored)).not.toMatch(/Secret Diary|Nobody/);
  });
});
