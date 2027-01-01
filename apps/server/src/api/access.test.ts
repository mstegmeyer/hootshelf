import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createTestApp } from "../test/app.ts";

/**
 * The routes that answer without sign-in. Each is mounted before
 * `requireUser` in `app.ts`; every other `/api/v1` route needs a session.
 */
const publicRoutes = [
  "GET /api/v1/health",
  "GET /api/v1/instance",
  "GET /api/v1/openapi.json",
  "GET /api/v1/wishlist/:token",
  "GET /api/v1/wishlist/:token/books/:id/cover",
  "PUT /api/v1/wishlist/:token/books/:id/mark",
  "DELETE /api/v1/wishlist/:token/books/:id/mark",
  "POST /api/v1/session",
  "POST /api/v1/setup",
];

/** Path parameters that are numbers rather than ids. */
const numberParams = new Set(["position"]);

const withParams = (path: string) =>
  path.replace(/:(\w+)(\{[^}]*\})?/g, (_, name: string) =>
    numberParams.has(name) ? "1" : randomUUID(),
  );

/** Every route the app registers under `/api/v1`, without middleware. */
function apiRoutes() {
  const { app } = createTestApp();
  const routes = app.routes
    .filter((r) => r.method !== "ALL" && r.path.startsWith("/api/v1/"))
    .map((r) => `${r.method} ${r.path}`);
  return [...new Set(routes)].sort();
}

async function requestWithoutSession(route: string) {
  const { request } = createTestApp();
  const [method = "", path = ""] = route.split(" ");
  const takesBody = !["GET", "HEAD", "OPTIONS"].includes(method);
  return request(withParams(path), {
    method,
    body: takesBody ? {} : undefined,
  });
}

describe("access to /api/v1", () => {
  const routes = apiRoutes();

  it("finds the app's routes", () => {
    expect(routes.length).toBeGreaterThan(publicRoutes.length);
    for (const route of publicRoutes) expect(routes).toContain(route);
  });

  it.each(routes.filter((route) => !publicRoutes.includes(route)))(
    "%s requires sign-in",
    async (route) => {
      const res = await requestWithoutSession(route);
      expect(res.status, `${route} answered without sign-in`).toBe(401);
      expect(await res.json()).toMatchObject({
        error: { code: "unauthorized" },
      });
    },
  );

  it.each(publicRoutes)("%s answers without sign-in", async (route) => {
    const res = await requestWithoutSession(route);
    expect(res.status, `${route} is no longer public`).not.toBe(401);
  });
});

const closedToKeys = [
  "DELETE /api/v1/session",
  "PATCH /api/v1/account",
  "PUT /api/v1/account/language",
  "PUT /api/v1/account/password",
  "GET /api/v1/account/app-passwords",
  "POST /api/v1/account/app-passwords",
  "DELETE /api/v1/account/app-passwords/:id",
  "GET /api/v1/account/api-keys",
  "POST /api/v1/account/api-keys",
  "DELETE /api/v1/account/api-keys/:id",
  "GET /api/v1/account/phones",
  "GET /api/v1/account/player-settings",
  "PATCH /api/v1/account/player-settings",
  "GET /api/v1/users",
  "POST /api/v1/users",
  "GET /api/v1/users/default-language",
  "PUT /api/v1/users/default-language",
  "PUT /api/v1/users/:id/password",
  "PUT /api/v1/users/:id/role",
  "DELETE /api/v1/users/:id",
  "DELETE /api/v1/locations/:id",
  "DELETE /api/v1/genres/:id",
  "DELETE /api/v1/series/:id",
  "POST /api/v1/books/remove",
  "DELETE /api/v1/books/:id/cover",
  "DELETE /api/v1/books/:id/copies/:copyId",
  "DELETE /api/v1/marks/:id",
  "GET /api/v1/uploads/waiting",
  "GET /api/v1/uploads/import-batch",
  "GET /api/v1/uploads/import-batch/cover",
  "GET /api/v1/uploads/import-batch/lookup",
  "POST /api/v1/uploads/import-batch",
  "GET /api/v1/uploads/import-audiobooks",
  "GET /api/v1/uploads/import-audiobooks/cover",
  "GET /api/v1/uploads/import-audiobooks/lookup",
  "POST /api/v1/uploads/import-audiobooks",
  "DELETE /api/v1/uploads/:id",
  "DELETE /api/v1/files/:fileId",
  "DELETE /api/v1/files/:fileId/transcript",
  "GET /api/v1/file-patterns",
  "PUT /api/v1/file-patterns",
  "POST /api/v1/file-patterns/moves",
  "GET /api/v1/catalogues",
  "PATCH /api/v1/catalogues",
  "POST /api/v1/catalogues/test",
  "DELETE /api/v1/contacts/:id",
  "DELETE /api/v1/loans/:id",
  "DELETE /api/v1/reading/books/:bookId",
  "GET /api/v1/reading/wishlist-link",
  "POST /api/v1/reading/wishlist-link",
  "PUT /api/v1/reading/wishlist-link/setting",
  "DELETE /api/v1/reading/wishlist-link",
  "DELETE /api/v1/reading/wishes/:id/mark",
  "DELETE /api/v1/imports/reading/:id",
  "DELETE /api/v1/statistics/goals/:year",
];

const openToWriteKeys = [
  "PUT /api/v1/files/:fileId/transcript",
  "POST /api/v1/files/:fileId/transcript/lines",
  "POST /api/v1/locations",
  "PATCH /api/v1/locations/:id",
  "POST /api/v1/locations/:id/move-books",
  "POST /api/v1/genres",
  "PATCH /api/v1/genres/:id",
  "POST /api/v1/series",
  "PATCH /api/v1/series/:id",
  "POST /api/v1/books",
  "POST /api/v1/books/move-copies",
  "POST /api/v1/books/move-copies/back",
  "POST /api/v1/books/genre",
  "POST /api/v1/books/genre/back",
  "PATCH /api/v1/books/:id",
  "PUT /api/v1/books/:id/cover",
  "POST /api/v1/books/:id/cover/lookup",
  "POST /api/v1/books/:id/cover/choose",
  "POST /api/v1/books/:id/lookup",
  "POST /api/v1/books/:id/compare",
  "POST /api/v1/books/:id/copies",
  "PATCH /api/v1/books/:id/copies/:copyId",
  "POST /api/v1/books/:id/files",
  "PUT /api/v1/marks/:id",
  "POST /api/v1/uploads",
  "PUT /api/v1/uploads/:id/files",
  "POST /api/v1/contacts",
  "PATCH /api/v1/contacts/:id",
  "POST /api/v1/loans/lent",
  "POST /api/v1/loans/borrowed",
  "POST /api/v1/loans/:id/return",
  "PATCH /api/v1/loans/:id",
  "PUT /api/v1/reading/books/:bookId",
  "POST /api/v1/reading/books/:bookId/progress",
  "DELETE /api/v1/reading/books/:bookId/progress/:id",
  "POST /api/v1/reading/books/:bookId/finish",
  "POST /api/v1/reading/books/:bookId/reopen",
  "PUT /api/v1/reading/books/:bookId/review",
  "PUT /api/v1/reading/books/:bookId/start-date",
  "PUT /api/v1/reading/books/:bookId/want-place",
  "PUT /api/v1/reading/positions/:fileId",
  "PUT /api/v1/reading/wishes/:id/mark",
  "POST /api/v1/imports/reading",
  "POST /api/v1/imports/reading/:id/lookup",
  "POST /api/v1/imports/reading/:id/apply",
  "PUT /api/v1/statistics/goals/:year",
  "POST /api/v1/sync/pull",
];

const openToAllKeys = [
  "GET /api/v1/books",
  "GET /api/v1/books/:bookId/marks",
  "GET /api/v1/books/:id",
  "GET /api/v1/books/:id/cover",
  "GET /api/v1/books/facets",
  "GET /api/v1/books/known",
  "GET /api/v1/books/languages",
  "GET /api/v1/books/shelves",
  "GET /api/v1/books/suggestions",
  "GET /api/v1/books/summary",
  "GET /api/v1/contacts",
  "GET /api/v1/export/library.csv",
  "GET /api/v1/export/reading.csv",
  "GET /api/v1/files/:fileId",
  "GET /api/v1/files/:fileId/info",
  "GET /api/v1/files/:fileId/tracks",
  "GET /api/v1/files/:fileId/tracks/:position",
  "GET /api/v1/files/:fileId/transcript",
  "GET /api/v1/files/:fileId/transcript.vtt",
  "GET /api/v1/files/:fileId/transcript/lines",
  "GET /api/v1/genres",
  "GET /api/v1/imports/reading/:id",
  "GET /api/v1/loans/borrowed",
  "GET /api/v1/loans/lent",
  "GET /api/v1/loans/returned",
  "GET /api/v1/locations",
  "GET /api/v1/marks",
  "GET /api/v1/marks/shared",
  "GET /api/v1/metadata/cover",
  "GET /api/v1/metadata/covers",
  "GET /api/v1/metadata/isbn/:isbn",
  "GET /api/v1/metadata/search",
  "GET /api/v1/metadata/url",
  "GET /api/v1/reading/abandoned",
  "GET /api/v1/reading/books/:bookId",
  "GET /api/v1/reading/books/:bookId/household",
  "GET /api/v1/reading/books/:bookId/next",
  "GET /api/v1/reading/current",
  "GET /api/v1/reading/finished",
  "GET /api/v1/reading/household/activity",
  "GET /api/v1/reading/household/current",
  "GET /api/v1/reading/household/wishlists",
  "GET /api/v1/reading/positions",
  "GET /api/v1/reading/positions/:fileId",
  "GET /api/v1/reading/want",
  "GET /api/v1/series",
  "GET /api/v1/session",
  "GET /api/v1/statistics",
  "GET /api/v1/statistics/finished",
  "GET /api/v1/statistics/finished/undated",
  "GET /api/v1/statistics/goals/:year",
  "GET /api/v1/statistics/members",
  "GET /api/v1/statistics/read",
  "GET /api/v1/transcripts/search",
  "GET /api/v1/uploads/:id",
  "GET /api/v1/uploads/:id/cover",
  "GET /api/v1/uploads/import",
];

async function setupKeys() {
  const app = createTestApp();
  const session = await app.setupAdmin();
  const createKey = async (access: "read" | "write", token = session) => {
    const res = await app.request("/api/v1/account/api-keys", {
      method: "POST",
      token,
      body: { name: "Agent", access },
    });
    expect(res.status).toBe(201);
    return (await res.json()) as { apiKey: { id: string }; secret: string };
  };
  const call = async (route: string, token: string) => {
    const [method = "", path = ""] = route.split(" ");
    const takesBody = !["GET", "HEAD"].includes(method);
    const res = await app.request(withParams(path), {
      method,
      token,
      body: takesBody ? {} : undefined,
    });
    const text = await res.text();
    const code = res.ok
      ? undefined
      : (JSON.parse(text) as { error: { code: string } }).error.code;
    return { status: res.status, code };
  };
  return { ...app, session, createKey, call };
}

describe("what an API key may do", () => {
  const routes = apiRoutes().filter((route) => !publicRoutes.includes(route));
  const changing = routes.filter((route) => !route.startsWith("GET "));

  it("decides every route", () => {
    const lists = [closedToKeys, openToWriteKeys, openToAllKeys];
    for (const route of routes) {
      expect(
        lists.filter((list) => list.includes(route)),
        `${route} has to be in exactly one of the lists`,
      ).toHaveLength(1);
    }
    for (const route of lists.flat()) expect(routes).toContain(route);
  });

  it("refuses a write key of an admin exactly the closed routes", async () => {
    const { createKey, call } = await setupKeys();
    const { secret } = await createKey("write");
    const refused: string[] = [];
    for (const route of routes) {
      const { status, code } = await call(route, secret);
      expect(status, route).not.toBe(401);
      if (code === "key_not_allowed") {
        expect(status, route).toBe(403);
        refused.push(route);
      }
    }
    expect(refused.sort()).toEqual([...closedToKeys].sort());
  });

  it("refuses a read key of an admin every change too", async () => {
    const { createKey, call } = await setupKeys();
    const { secret } = await createKey("read");
    const refused: string[] = [];
    for (const route of routes) {
      const { code } = await call(route, secret);
      if (code === "key_not_allowed") refused.push(route);
    }
    expect(refused.sort()).toEqual(
      [...new Set([...closedToKeys, ...changing])].sort(),
    );
  });

  it("tells a member's key the same about admin routes", async () => {
    const { request, session, signIn, createKey, call } = await setupKeys();
    await request("/api/v1/users", {
      method: "POST",
      token: session,
      body: {
        name: "Member",
        email: "member@example.com",
        password: "password123",
        role: "member",
      },
    });
    const { token } = await signIn("member@example.com", "password123");
    const { secret } = await createKey("write", token ?? "");

    expect(await call("GET /api/v1/users", secret)).toEqual({
      status: 403,
      code: "key_not_allowed",
    });
  });

  it("refuses to replace a file with a key", async () => {
    const { request, createKey } = await setupKeys();
    const { secret } = await createKey("write");
    const attach = (body: object) =>
      request(`/api/v1/books/${randomUUID()}/files`, {
        method: "POST",
        token: secret,
        body,
      });

    const replacing = await attach({ upload: randomUUID(), replace: true });
    expect(replacing.status).toBe(403);
    expect(await replacing.json()).toMatchObject({
      error: { code: "key_not_allowed" },
    });
    expect((await attach({ upload: randomUUID() })).status).toBe(404);
  });

  it("takes a key with spaces around it and any case of Bearer", async () => {
    const { request, createKey } = await setupKeys();
    const { secret } = await createKey("read");
    const res = await request("/api/v1/session", {
      headers: { authorization: `bearer   ${secret}  ` },
    });
    expect(res.status).toBe(200);
  });

  it("judges a request with a key by the key alone", async () => {
    const { request, createKey } = await setupKeys();
    const { secret } = await createKey("read");
    const signedIn = await request("/api/v1/session", {
      method: "POST",
      body: { email: "admin@example.com", password: "password123" },
    });
    const cookie = signedIn.headers
      .getSetCookie()
      .map((value) => value.split(";")[0])
      .join("; ");
    const post = (authorization: string) =>
      request("/api/v1/series", {
        method: "POST",
        headers: { cookie, authorization, origin: "http://localhost" },
        body: { name: "Dune" },
      });

    expect(
      (await request("/api/v1/session", { headers: { cookie } })).status,
    ).toBe(200);
    expect((await post(`Bearer ${secret}`)).status).toBe(403);
    expect((await post("Bearer hoot_unknown")).status).toBe(401);
  });

  it("is not fooled by another spelling of a closed path", async () => {
    const { request, createKey } = await setupKeys();
    const { secret } = await createKey("write");
    for (const path of [
      "/api/v1/%61ccount/api-keys",
      "/api/v1/account%2Fapi-keys",
      "/api/v1/reading/%77ishlist-link",
      "/api/v1/%75sers",
      "/api/v1/account/",
      "/api/v1//account/api-keys",
    ]) {
      const res = await request(path, { token: secret });
      expect([403, 404], path).toContain(res.status);
    }
  });

  it("forgets a revoked key at once", async () => {
    const { request, session, createKey, call } = await setupKeys();
    const { apiKey, secret } = await createKey("read");
    expect((await call("GET /api/v1/session", secret)).status).toBe(200);

    await request(`/api/v1/account/api-keys/${apiKey.id}`, {
      method: "DELETE",
      token: session,
    });

    expect(await call("GET /api/v1/session", secret)).toEqual({
      status: 401,
      code: "unauthorized",
    });
  });

  it("keeps a key through a password change", async () => {
    const { request, session, createKey, call } = await setupKeys();
    const { secret } = await createKey("read");

    const changed = await request("/api/v1/account/password", {
      method: "PUT",
      token: session,
      body: { currentPassword: "password123", newPassword: "password456" },
    });
    expect(changed.status).toBe(200);

    expect((await call("GET /api/v1/session", secret)).status).toBe(200);
  });
});
