import { describe, expect, it } from "vitest";
import { createTestApp } from "../test/app.ts";

const link = "/api/v1/reading/wishlist-link";

/** The app and the cookie of its signed-in admin. */
async function signedIn(env: Record<string, string> = {}) {
  const { app, request, setupAdmin } = createTestApp(env);
  const token = await setupAdmin();
  const res = await request("/api/v1/session", {
    method: "POST",
    body: { email: "admin@example.com", password: "password123" },
  });
  const cookie = res.headers.getSetCookie()[0]?.split(";")[0] ?? "";
  /** A POST without a body, as another page can send one unasked. */
  const post = (headers: Record<string, string>) =>
    app.request(link, { method: "POST", headers: { cookie, ...headers } });
  return { app, post, request, token };
}

/** With the `Sec-Fetch-Site` of a browser over HTTPS, and without, as over HTTP. */
const withAndWithout = (site: string): Record<string, string>[] => [
  { "sec-fetch-site": site },
  {},
];

describe("a change another origin sends with the session cookie", () => {
  it.each([
    ["another port", "192.168.1.20:3000", "http://192.168.1.20:8080"],
    ["a sibling subdomain", "books.example.net", "https://blog.example.net"],
  ])("is refused from %s", async (_, host, origin) => {
    const { post } = await signedIn();
    for (const site of withAndWithout("same-site")) {
      const res = await post({ host, origin, ...site });
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({
        error: { code: "forbidden", message: expect.stringMatching(/\w/) },
      });
    }
  });

  it("is refused without an origin, or with one that names none", async () => {
    const { post } = await signedIn();
    const host = "localhost";
    expect((await post({ host })).status).toBe(403);
    expect((await post({ host, origin: "null" })).status).toBe(403);
    const plain = { host, "content-type": "text/plain" };
    expect((await post(plain)).status).toBe(403);
  });

  it("works from the app itself", async () => {
    const { post } = await signedIn();
    for (const site of withAndWithout("same-origin")) {
      const host = "192.168.1.20:3000";
      const res = await post({ host, origin: `http://${host}`, ...site });
      expect(res.status).toBe(201);
    }
    expect((await post({ "sec-fetch-site": "same-origin" })).status).toBe(201);
  });

  it("knows BASE_URL behind a proxy that rewrites Host, and TRUSTED_ORIGINS", async () => {
    const { app, request } = createTestApp({
      BASE_URL: "https://books.example.net",
      TRUSTED_ORIGINS: "http://192.168.1.20:3000",
    });
    await request("/api/v1/setup", {
      method: "POST",
      headers: { origin: "https://books.example.net" },
      body: {
        name: "Admin",
        email: "admin@example.com",
        password: "password123",
      },
    });
    const res = await request("/api/v1/session", {
      method: "POST",
      headers: { origin: "https://books.example.net" },
      body: { email: "admin@example.com", password: "password123" },
    });
    const cookie = res.headers.getSetCookie()[0]?.split(";")[0] ?? "";
    for (const origin of [
      "https://books.example.net",
      "http://192.168.1.20:3000",
    ]) {
      const posted = await app.request(link, {
        method: "POST",
        headers: { cookie, origin, host: "hootshelf:3000" },
      });
      expect(posted.status).toBe(201);
    }
  });

  it("asks nothing of a bearer token, but does of Basic credentials", async () => {
    const { app, token } = await signedIn();
    const send = (authorization: string) =>
      app.request(link, { method: "POST", headers: { authorization } });
    expect((await send(`Bearer ${token}`)).status).toBe(201);
    expect((await send("Basic YTpi")).status).toBe(403);
  });

  it("leaves a DELETE and a JSON body alone, which browsers ask about first", async () => {
    const { app, request } = await signedIn();
    const removed = await app.request("/api/v1/session", {
      method: "DELETE",
      headers: { origin: "http://evil.example" },
    });
    expect(removed.status).not.toBe(403);
    const res = await request("/api/v1/session", {
      method: "POST",
      headers: { origin: "http://evil.example" },
      body: { email: "admin@example.com", password: "password123" },
    });
    expect(res.status).toBe(200);
  });
});
