import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { apiKey, bookFile, user } from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { addAudiobook, addEbook, bareBook } from "../../test/books.ts";
import { testClock } from "../../test/clock.ts";
import { connectMcp } from "../../test/mcp.ts";
import { tools } from "../mcp/server.ts";
import { defineTool } from "../mcp/tool.ts";
import { type PassTarget, passLifetimeMs } from "./passes.ts";

// No tool hands out a pass yet, so the test offers one of its own.
const handOut = defineTool({
  name: "hand_out",
  description: "hand_out",
  input: z.object({
    upload: z.string().optional(),
    file: z.string().optional(),
  }),
  writes: false,
  run: async (caller, input) => caller.issuePass(input as PassTarget),
});
tools.push(handOut);

const start = 1_700_000_000_000;

async function setup() {
  const clock = testClock(start);
  const app = createTestApp({}, { clock });
  const token = await app.setupAdmin();
  const res = await app.request("/api/v1/account/api-keys", {
    method: "POST",
    token,
    body: { name: "Agent", access: "write" },
  });
  const key = (await res.json()) as { apiKey: { id: string }; secret: string };
  const { call } = await connectMcp(app.app, key.secret);
  const passFor = async (target: PassTarget) =>
    (await call("hand_out", target)).data as {
      secret: string;
      expiresAt: number;
    };
  /** The status a request with `secret` gets, and its error code. */
  const send = async (secret: string, method: string, path: string) => {
    const res = await app.app.request(`/api/v1${path}`, {
      method,
      headers: { authorization: `Bearer ${secret}` },
      body: method === "PUT" ? "x" : undefined,
    });
    const text = res.ok ? "" : await res.text();
    const error = text ? JSON.parse(text).error : undefined;
    return { status: res.status, code: error?.code, message: error?.message };
  };
  return { ...app, clock, token, key, passFor, send };
}

const refused = { status: 403, code: "key_not_allowed" };
const notItsOwn = "This pass opens only its own upload or file";
const unknown = { status: 401, code: "unauthorized" };
const piece = (id: string) =>
  `/uploads/${id}/files?name=a.epub&offset=0&total=1`;

describe("passes", () => {
  it("opens its upload and nothing else", async () => {
    const { token, startUpload, passFor, send } = await setup();
    const id = await startUpload(token);
    const other = await startUpload(token);
    const { secret, expiresAt } = await passFor({ upload: id });
    expect(secret).toMatch(/^hootpass_[a-z2-9]{32}$/);
    expect(expiresAt).toBe(start + passLifetimeMs);

    expect((await send(secret, "PUT", piece(id))).status).toBe(200);
    // The upload's one byte is no EPUB: the route was reached.
    expect((await send(secret, "GET", `/uploads/${id}`)).code).toBe(
      "unreadable_file",
    );
    for (const [method, path] of [
      ["GET", `/uploads/${other}`],
      ["PUT", piece(other)],
      ["DELETE", `/uploads/${id}`],
      ["HEAD", `/uploads/${id}`],
      ["GET", `/uploads/${id}/cover`],
      ["POST", "/uploads"],
      ["POST", "/books"],
      ["GET", "/books"],
      ["GET", `/files/${id}`],
    ] as const) {
      const got = await send(secret, method, path);
      expect([method, path, got.status]).toEqual([method, path, 403]);
    }
    expect(await send(secret, "POST", "/books")).toEqual({
      ...refused,
      message: notItsOwn,
    });
  });

  it("opens its file and its tracks only", async () => {
    const { db, ebookDir, audiobookDir, clock, passFor, send } = await setup();
    const fileOf = (bookId: string) =>
      db
        .select({ id: bookFile.id })
        .from(bookFile)
        .where(eq(bookFile.bookId, bookId))
        .get()?.id ?? "";
    const ebookBook = bareBook(db, { title: "Read" }, clock);
    addEbook(db, ebookDir, ebookBook, "Read.epub");
    const audioBook = bareBook(db, { title: "Heard" }, clock);
    addAudiobook(db, audiobookDir, audioBook, "Heard", ["1.mp3", "2.mp3"]);
    const ebook = fileOf(ebookBook);
    const audio = fileOf(audioBook);
    const forEbook = (await passFor({ file: ebook })).secret;
    const forAudio = (await passFor({ file: audio })).secret;

    for (const method of ["GET", "HEAD"]) {
      expect((await send(forEbook, method, `/files/${ebook}`)).status).toBe(
        200,
      );
      expect(
        (await send(forAudio, method, `/files/${audio}/tracks/1`)).status,
      ).toBe(200);
    }
    expect((await send(forAudio, "GET", `/files/${audio}`)).code).toBe(
      "is_audiobook",
    );
    for (const [method, path] of [
      ["GET", `/files/${audio}`],
      ["GET", `/files/${audio}/tracks/0`],
      ["GET", `/files/${ebook}/info`],
      ["GET", `/files/${ebook}/tracks`],
      ["GET", `/files/${ebook}/tracks/0/more`],
      ["GET", `/files/${ebook}/tracks/one`],
      ["GET", `/files/${ebook}x`],
      ["DELETE", `/files/${ebook}`],
      ["GET", `/books/${ebookBook}`],
    ] as const) {
      expect([method, path, await send(forEbook, method, path)]).toEqual([
        method,
        path,
        { ...refused, message: notItsOwn },
      ]);
    }
  });

  it("never does more than its key", async () => {
    const { db, token, startUpload, passFor, send } = await setup();
    const id = await startUpload(token);
    const { secret } = await passFor({ upload: id });

    db.update(apiKey).set({ access: "read" }).run();
    expect(await send(secret, "PUT", piece(id))).toEqual({
      ...refused,
      message: "This API key may not do this",
    });
  });

  it("ends after an hour", async () => {
    const { token, startUpload, clock, passFor, send } = await setup();
    const id = await startUpload(token);
    const { secret } = await passFor({ upload: id });
    clock.advance(passLifetimeMs - 1);
    expect((await send(secret, "PUT", piece(id))).status).toBe(200);
    clock.advance(1);
    expect(await send(secret, "GET", `/uploads/${id}`)).toMatchObject(unknown);
  });

  it("ends with its key", async () => {
    const { db, token, key, startUpload, passFor, send, request } =
      await setup();
    const id = await startUpload(token);
    const { secret } = await passFor({ upload: id });
    const put = () => send(secret, "PUT", piece(id));
    expect(await send("hootpass_unknown", "PUT", piece(id))).toMatchObject(
      unknown,
    );

    db.update(user).set({ banned: true }).where(eq(user.role, "admin")).run();
    expect(await put()).toMatchObject(unknown);
    db.update(user).set({ banned: false }).where(eq(user.role, "admin")).run();
    expect((await put()).status).toBe(200);

    await request(`/api/v1/account/api-keys/${key.apiKey.id}`, {
      method: "DELETE",
      token,
    });
    expect(await put()).toMatchObject(unknown);
  });

  it("is no key for /mcp", async () => {
    const app = await setup();
    const { secret } = await app.passFor({ upload: "u" });
    await expect(connectMcp(app.app, secret)).rejects.toThrow();
    const res = await app.app.request("/mcp", {
      method: "POST",
      headers: { authorization: `Bearer ${secret}` },
    });
    expect(res.status).toBe(401);
  });
});
