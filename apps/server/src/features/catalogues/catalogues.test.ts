import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setMeta } from "../../db/meta.ts";
import { createTestApp } from "../../test/app.ts";
import { recordedResponse } from "../metadata/fixtures/recorded.ts";
import type { SourceName } from "../metadata/source.ts";
import { testIsbn } from "./service.ts";

function stubSources() {
  const asked: { source: SourceName; url: string; method: string }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: URL, init?: RequestInit) => {
      const url = new URL(input);
      const { source, status, body, contentType } = recordedResponse(url);
      asked.push({
        source,
        url: url.toString(),
        method: init?.method ?? "GET",
      });
      return new Response(body, {
        status,
        headers: { "content-type": contentType },
      });
    }),
  );
  return asked;
}

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("catalogue settings", () => {
  it("reports default settings when nothing is configured", async () => {
    const { request, setupAdmin } = createTestApp({});
    const token = await setupAdmin();

    const res = await request("/api/v1/catalogues", { token });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      catalogues: [
        { id: "openlibrary", enabled: true, status: "on" },
        { id: "googlebooks", enabled: true, status: "needs_key" },
        { id: "dnb", enabled: true, status: "on" },
        { id: "bnf", enabled: true, status: "on" },
        { id: "bne", enabled: true, status: "on" },
      ],
      dnbFirstForGerman: true,
      googleBooksKey: { source: "none", lastFour: null },
      dnbCovers: { enabled: false, source: "none" },
    });
  });

  it("restricts all routes to admins", async () => {
    const { request, setupAdmin, signIn } = createTestApp({});
    const adminToken = await setupAdmin();
    await request("/api/v1/users", {
      method: "POST",
      token: adminToken,
      body: {
        name: "Member",
        email: "member@example.com",
        password: "password123",
      },
    });
    const { token: memberToken } = await signIn(
      "member@example.com",
      "password123",
    );
    expect(memberToken).toBeTruthy();

    for (const [method, path] of [
      ["GET", "/api/v1/catalogues"],
      ["PATCH", "/api/v1/catalogues"],
      ["POST", "/api/v1/catalogues/test"],
    ] as const) {
      const res = await request(path, {
        method,
        token: memberToken ?? undefined,
        body: method === "PATCH" ? { dnbCovers: true } : undefined,
      });
      expect(res.status).toBe(403);
    }
  });

  it("stores a Google Books key in the database, never returns it, and uses it on the next lookup", async () => {
    const { request, setupAdmin } = createTestApp({});
    const token = await setupAdmin();
    const secretKey = "AIzaSyExampleKey1234";

    const beforeAsked = stubSources();
    await request("/api/v1/metadata/isbn/9783257229530", { token });
    expect(beforeAsked.map((r) => r.source)).not.toContain("googlebooks");

    const patchRes = await request("/api/v1/catalogues", {
      method: "PATCH",
      token,
      body: { googleBooksApiKey: secretKey },
    });
    expect(patchRes.status).toBe(200);
    const bodyText = await patchRes.text();
    expect(bodyText).not.toContain(secretKey);
    const updated = JSON.parse(bodyText);
    expect(updated.googleBooksKey).toEqual({
      source: "database",
      lastFour: "1234",
    });
    expect(
      updated.catalogues.find((c: { id: string }) => c.id === "googlebooks"),
    ).toEqual({
      id: "googlebooks",
      enabled: true,
      status: "on",
    });

    const afterAsked = stubSources();
    const lookupRes = await request("/api/v1/metadata/isbn/9783257229530", {
      token,
    });
    expect(lookupRes.status).toBe(200);
    const gbCall = afterAsked.find((r) => r.source === "googlebooks");
    expect(gbCall?.url).toContain(`key=${secretKey}`);

    // Removing the key disables Google Books lookups again.
    const removeRes = await request("/api/v1/catalogues", {
      method: "PATCH",
      token,
      body: { googleBooksApiKey: null },
    });
    expect(removeRes.status).toBe(200);
    expect((await removeRes.json()).googleBooksKey).toEqual({
      source: "none",
      lastFour: null,
    });
  });

  it("keeps environment variables in precedence over database changes", async () => {
    const { request, setupAdmin } = createTestApp({
      GOOGLE_BOOKS_API_KEY: "env-secret-9876",
      DNB_COVERS_URL: "https://portal.dnb.de/opac/mvb/cover",
    });
    const token = await setupAdmin();

    const getRes = await request("/api/v1/catalogues", { token });
    expect(getRes.status).toBe(200);
    expect(await getRes.json()).toMatchObject({
      googleBooksKey: { source: "env", lastFour: "9876" },
      dnbCovers: { enabled: true, source: "env" },
    });

    const patchRes = await request("/api/v1/catalogues", {
      method: "PATCH",
      token,
      body: { googleBooksApiKey: "browser-key-0000", dnbCovers: false },
    });
    expect(patchRes.status).toBe(200);
    expect(await patchRes.json()).toMatchObject({
      googleBooksKey: { source: "env", lastFour: "9876" },
      dnbCovers: { enabled: true, source: "env" },
    });
  });

  it("applies custom order, on/off switches, dnbFirstForGerman, and DNB covers to lookups", async () => {
    const { request, setupAdmin } = createTestApp({
      GOOGLE_BOOKS_API_KEY: "test-key",
    });
    const token = await setupAdmin();

    const patchRes = await request("/api/v1/catalogues", {
      method: "PATCH",
      token,
      body: {
        order: ["googlebooks", "dnb", "openlibrary"],
        dnbFirstForGerman: false,
        enabled: { openlibrary: false },
        dnbCovers: true,
      },
    });
    expect(patchRes.status).toBe(200);
    expect(await patchRes.json()).toEqual({
      catalogues: [
        { id: "googlebooks", enabled: true, status: "on" },
        { id: "dnb", enabled: true, status: "on" },
        { id: "openlibrary", enabled: false, status: "off" },
        // Not named by a client from before they existed, so they come last.
        { id: "bnf", enabled: true, status: "on" },
        { id: "bne", enabled: true, status: "on" },
      ],
      dnbFirstForGerman: false,
      googleBooksKey: { source: "env", lastFour: "-key" },
      dnbCovers: { enabled: true, source: "database" },
    });

    const asked = stubSources();
    const lookupRes = await request("/api/v1/metadata/isbn/9783257229530", {
      token,
    });
    expect(lookupRes.status).toBe(200);
    // Only non-HEAD calls in order: googlebooks first, then dnb; openlibrary is skipped.
    expect(
      asked.filter((r) => r.method !== "HEAD").map((r) => r.source),
    ).toEqual(["googlebooks", "dnb"]);
    // DNB cover HEAD request was made because dnbCovers was enabled in DB.
    expect(asked.some((r) => r.method === "HEAD")).toBe(true);
  });

  it("keeps an order saved before the BnF and the BNE were added", async () => {
    const { db, request, setupAdmin } = createTestApp({});
    const token = await setupAdmin();
    setMeta(
      db,
      "catalogue.order",
      JSON.stringify(["dnb", "openlibrary", "googlebooks"]),
    );
    const res = await request("/api/v1/catalogues", { token });
    const { catalogues } = await res.json();
    expect(catalogues.map(({ id }: { id: string }) => id)).toEqual([
      "dnb",
      "openlibrary",
      "googlebooks",
      "bnf",
      "bne",
    ]);
  });

  it("follows the order and the switch for a French ISBN", async () => {
    const { request, setupAdmin } = createTestApp({});
    const token = await setupAdmin();
    const askedWith = async (body: unknown) => {
      await request("/api/v1/catalogues", { method: "PATCH", token, body });
      const asked = stubSources();
      await request("/api/v1/metadata/isbn/9782072895098", { token });
      return [...new Set(asked.map(({ source }) => source))];
    };
    expect(await askedWith({ dnbFirstForGerman: false })).toEqual([
      "openlibrary",
      "dnb",
      "bnf",
    ]);
    expect(await askedWith({ enabled: { bnf: false } })).toEqual([
      "openlibrary",
      "dnb",
    ]);
  });

  it("rejects an invalid order list", async () => {
    const { request, setupAdmin } = createTestApp({});
    const token = await setupAdmin();

    const res = await request("/api/v1/catalogues", {
      method: "PATCH",
      token,
      body: { order: ["openlibrary", "openlibrary", "dnb"] },
    });
    expect(res.status).toBe(400);
  });

  it("locks changes in demo mode while keeping read access", async () => {
    const { request, setupAdmin } = createTestApp({ DEMO: "on" });
    const token = await setupAdmin();

    const getRes = await request("/api/v1/catalogues", { token });
    expect(getRes.status).toBe(200);

    const patchRes = await request("/api/v1/catalogues", {
      method: "PATCH",
      token,
      body: { dnbFirstForGerman: false },
    });
    expect(patchRes.status).toBe(403);
    expect((await patchRes.json()).error.code).toBe("demo_locked");
  });
});

describe("catalogue tests", () => {
  it("reports ok, no_key, and disabled results", async () => {
    const { request, setupAdmin } = createTestApp({});
    const token = await setupAdmin();
    await request("/api/v1/catalogues", {
      method: "PATCH",
      token,
      body: { enabled: { dnb: false } },
    });
    stubSources();

    const res = await request("/api/v1/catalogues/test", {
      method: "POST",
      token,
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      isbn: testIsbn,
      results: [
        {
          id: "openlibrary",
          status: "ok",
          durationMs: expect.any(Number),
          httpStatus: null,
        },
        {
          id: "googlebooks",
          status: "no_key",
          durationMs: null,
          httpStatus: null,
        },
        {
          id: "dnb",
          status: "disabled",
          durationMs: null,
          httpStatus: null,
        },
        {
          id: "bnf",
          status: "ok",
          durationMs: expect.any(Number),
          httpStatus: null,
        },
        {
          id: "bne",
          status: "ok",
          durationMs: expect.any(Number),
          httpStatus: null,
        },
        {
          id: "dnb_covers",
          status: "disabled",
          durationMs: null,
          httpStatus: null,
        },
      ],
    });
  });

  it("classifies 429 rate limits, timeouts, HTTP errors, and DNB covers", async () => {
    const { request, setupAdmin } = createTestApp({
      GOOGLE_BOOKS_API_KEY: "test-key",
      DNB_COVERS_URL: "https://portal.dnb.de/opac/mvb/cover",
    });
    const token = await setupAdmin();

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: URL, init?: RequestInit) => {
        const url = new URL(input);
        if (url.hostname.includes("openlibrary")) {
          const err = new Error("timed out");
          err.name = "TimeoutError";
          throw err;
        }
        if (url.hostname.includes("googleapis")) {
          return new Response("quota exceeded", { status: 429 });
        }
        if (init?.method === "HEAD") {
          return new Response("", {
            status: 200,
            headers: { "content-type": "image/jpeg" },
          });
        }
        return new Response("server error", { status: 503 });
      }),
    );

    const res = await request("/api/v1/catalogues/test", {
      method: "POST",
      token,
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      isbn: testIsbn,
      results: [
        {
          id: "openlibrary",
          status: "timeout",
          durationMs: expect.any(Number),
          httpStatus: null,
        },
        {
          id: "googlebooks",
          status: "rate_limited",
          durationMs: expect.any(Number),
          httpStatus: 429,
        },
        {
          id: "dnb",
          status: "error",
          durationMs: expect.any(Number),
          httpStatus: 503,
        },
        {
          id: "bnf",
          status: "error",
          durationMs: expect.any(Number),
          httpStatus: 503,
        },
        {
          id: "bne",
          status: "error",
          durationMs: expect.any(Number),
          httpStatus: 503,
        },
        {
          id: "dnb_covers",
          status: "ok",
          durationMs: expect.any(Number),
          httpStatus: null,
        },
      ],
    });
  });

  it("can test a single catalogue via ?target=", async () => {
    const { request, setupAdmin } = createTestApp({
      GOOGLE_BOOKS_API_KEY: "test-key",
    });
    const token = await setupAdmin();
    const asked = stubSources();

    const res = await request("/api/v1/catalogues/test?target=googlebooks", {
      method: "POST",
      token,
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      isbn: testIsbn,
      results: [
        {
          id: "googlebooks",
          status: "ok",
          durationMs: expect.any(Number),
          httpStatus: null,
        },
      ],
    });
    expect(asked.map((r) => r.source)).toEqual(["googlebooks"]);
  });
});
